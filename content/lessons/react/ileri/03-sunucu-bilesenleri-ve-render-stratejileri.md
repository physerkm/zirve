---
title: Sunucu Bileşenleri ve Render Stratejileri
summary: CSR, SSR, SSG ve ISR arasındaki fark, hydration ve uyuşmazlık hataları, React Server Components, 'use client' sınırı, Suspense ile akış, Server Function'lar ve bir sayfa için doğru stratejiyi seçmek.
level: advanced
---

React artık yalnızca tarayıcıda çalışan bir kütüphane değil. Next.js App Router gibi çatılarla bileşenlerin bir kısmı sunucuda, bir kısmı tarayıcıda çalışır. Kıdemli frontend mülakatlarında "SSR ile CSR farkı nedir?", "hydration hatası neden olur?" ve "Server Component ile Client Component farkı nedir?" soruları artık standarttır. Bu derste önce HTML'in nerede ve ne zaman üretildiğini, sonra React'in bunu bileşen düzeyine nasıl indirdiğini ele alıyoruz.

## Dört render stratejisi

Soru hep aynıdır: **sayfanın HTML'i nerede ve ne zaman üretilir?**

| Strateji | HTML nerede, ne zaman üretilir | Güçlü yanı | Zayıf yanı |
| --- | --- | --- | --- |
| CSR (istemcide render) | Tarayıcıda, JavaScript indikten sonra | Basit barındırma, uygulama gibi hızlı geçişler | İlk ekran geç gelir; arama motoru boş sayfa görebilir |
| SSR (sunucuda render) | Sunucuda, **her istekte** | Kişiye özel ve güncel içerik hemen görünür | Her istek sunucuyu çalıştırır; yavaş veri ilk baytı geciktirir |
| SSG (statik üretim) | **Derleme sırasında**, bir kez | CDN'den en hızlı yanıt, en ucuz barındırma | İçerik ancak yeniden derlemeyle güncellenir |
| ISR (artımlı yeniden üretim) | Derlemede, sonra belirli aralıklarla arka planda | SSG hızı, kabul edilebilir tazelik | Kısa süre eski içerik gösterilebilir; çatıya bağlıdır (ör. Next.js) |

Zirve'nin kendisi bir CSR uygulamasıdır: Vite ile derlenen tek sayfalık bir React uygulaması. İçerik ise API'den ya da okuma sürümünde derleme sırasında üretilmiş JSON dosyalarından gelir.

Bu stratejiler tek bir uygulamada bir arada kullanılabilir: pazarlama sayfaları SSG, ürün sayfaları ISR, sepet ve hesap sayfaları SSR ya da CSR.

## Hydration

SSR ve SSG'de tarayıcıya önce **hazır HTML** gelir; kullanıcı içeriği hemen görür ama düğmeler henüz çalışmaz. Ardından JavaScript iner ve React aynı bileşenleri tarayıcıda yeniden çalıştırarak var olan HTML'e olay işleyicilerini bağlar. Buna **hydration** denir. API'si `createRoot` değil `hydrateRoot`'tur.

Hydration'ın tek bir şartı vardır: **tarayıcıdaki ilk render, sunucunun ürettiği HTML ile aynı çıktıyı vermelidir.** Vermezse React bir uyuşmazlık (hydration mismatch) hatası yazar ve o bölümü tarayıcıda sıfırdan çizer; bu hem yavaştır hem de ekranda titremeye yol açar.

Uyuşmazlığın sık nedenleri:

- Render sırasında `Date.now()`, `new Date()` ya da `Math.random()` kullanmak
- `typeof window !== 'undefined'` gibi bir dalla sunucuda ve tarayıcıda farklı şey çizmek
- Sunucu ile tarayıcının saat dilimi ya da dil ayarının farklı olması (`toLocaleString`)
- Geçersiz HTML iç içeliği: `<p>` içinde `<div>`, `<a>` içinde `<a>`. Tarayıcı HTML'i düzeltir, React'in beklediği ağaç bozulur
- Tarayıcı eklentilerinin sayfaya öğe eklemesi

Çözüm, yalnızca tarayıcıda bilinebilen değeri **ilk render'dan sonra** göstermektir:

```tsx
function LocalTime() {
  const [time, setTime] = useState<string | null>(null);
  useEffect(() => setTime(new Date().toLocaleTimeString()), []);
  return <span>{time ?? '--:--'}</span>;
}
```

Sunucu ve tarayıcı ilk render'da aynı şeyi (`--:--`) çizer; gerçek saat effect'te gelir. Kaçınılmaz küçük farklar için (ör. bir zaman damgası) öğeye `suppressHydrationWarning` verilebilir; bu yalnızca o öğenin metni için geçerlidir ve hatayı gizler, düzeltmez.

## Sunucu bileşenleri

SSR'da bileşenlerin kodu hem sunucuda hem tarayıcıda çalışır; tarayıcı, sayfadaki **her** bileşenin JavaScript'ini yine indirir. **React Server Components (RSC)** bunu değiştirir: sunucu bileşeni **yalnızca sunucuda** çalışır ve kodu tarayıcıya hiç gönderilmez. Tarayıcıya bileşenin kendisi değil, ürettiği sonuç gider.

```tsx
// Sunucu bileşeni: async olabilir, veriyi doğrudan çeker.
export default async function ProductPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const product = await db.products.find(id); // Veritabanı istemcisi tarayıcıya gitmez.
  return (
    <article>
      <h1>{product.name}</h1>
      <Markdown source={product.description} /> {/* Büyük ayrıştırıcı kütüphane de gitmez. */}
      <AddToCartButton productId={product.id} />
    </article>
  );
}
```

| | Sunucu bileşeni | İstemci bileşeni |
| --- | --- | --- |
| Nerede çalışır | Yalnızca sunucuda (istekte ya da derlemede) | Sunucuda HTML için, sonra tarayıcıda |
| Kodu tarayıcıya gider mi | Hayır | Evet |
| `async`/`await` ile veri | Evet, doğrudan | Hayır; veri çekme kütüphanesi ya da `use` ile |
| `useState`, `useEffect`, olay işleyici | Hayır | Evet |
| Tarayıcı API'leri (`window`, `localStorage`) | Hayır | Evet (effect ya da olay içinde) |
| Gizli bilgiye erişim (veritabanı, API anahtarı) | Evet | Asla |

App Router'da bileşenler **varsayılan olarak sunucu bileşenidir**. Etkileşim gereken yerler istemci bileşeni olarak işaretlenir.

## 'use client' sınırı

Bir dosyanın başına yazılan `'use client'` o dosyayı **istemci tarafının giriş kapısı** yapar: dosyadaki bileşenler ve dosyanın içe aktardığı her şey tarayıcı paketine girer.

```tsx
'use client';

export function AddToCartButton({ productId }: { productId: string }) {
  const [adding, setAdding] = useState(false);
  return <button onClick={() => addToCart(productId, setAdding)}>Sepete ekle</button>;
}
```

Bu sınırla ilgili mülakatta sorulan kurallar:

- **İstemci bileşeni de sunucuda HTML olarak render edilir.** "Client" adı "yalnızca tarayıcıda çalışır" demek değildir; "tarayıcıya da gönderilir" demektir.
- **Sınırı geçen props serileştirilebilir olmalıdır**: dizgi, sayı, boolean, `null`/`undefined`, düz nesne, dizi, `Date`, `Map`, `Set`, `BigInt`, `Symbol.for` ile kaydedilmiş semboller, Promise ve JSX. Fonksiyonlar (Server Function'lar dışında) ve sınıf örnekleri geçemez.
- **İstemci bileşeni bir sunucu bileşenini içe aktaramaz**, ama onu `children` olarak alabilir. Böylece bir istemci kabuğu (ör. açılır panel) sunucuda render edilmiş içeriği sarabilir.
- **Sınırı ağacın olabildiğince aşağısına koyun.** Bütün sayfayı `'use client'` yapmak, sunucu bileşenlerinin bütün kazancını siler; yalnızca etkileşimli küçük parçayı istemci bileşeni yapın.

## Suspense ile akış

SSR'ın zayıf yanı, sayfanın en yavaş verisini beklemesidir. **Akış (streaming)** ile sunucu, hazır olan kısmı hemen gönderir; yavaş kısımlar hazır oldukça aynı yanıtın devamı olarak gelir. Sınırları `<Suspense>` çizer:

```tsx
export default function Dashboard() {
  return (
    <>
      <Header />
      <Suspense fallback={<ChartSkeleton />}>
        <SalesChart /> {/* Yavaş sorgu; geldiğinde iskeletin yerini alır. */}
      </Suspense>
    </>
  );
}
```

Akış, **şelale (waterfall)** sorununu kendiliğinden çözmez. Birbirine bağlı olmayan iki veriyi sırayla beklemek toplam süreyi ikisinin toplamı yapar:

```tsx
// Kötü: ikinci istek, birincisi bitince başlar.
const user = await getUser(id);
const orders = await getOrders(id);

// İyi: ikisi birlikte başlar; süre en yavaşı kadar olur.
const [user, orders] = await Promise.all([getUser(id), getOrders(id)]);
```

## Server Function'lar

Bir fonksiyonun gövdesinin başına ya da bir dosyanın başına yazılan `'use server'`, o fonksiyonları **tarayıcıdan çağrılabilen sunucu fonksiyonları** yapar (eski adıyla Server Actions). Tarayıcıya fonksiyonun kodu değil, ona giden bir referans gönderilir; çağrı bir ağ isteğine dönüşür. Formlarla birlikte kullanılır:

```tsx
async function deletePost(formData: FormData) {
  'use server';
  const session = await auth();
  const id = String(formData.get('id'));
  const post = await db.posts.find(id);
  if (!session || post?.authorId !== session.userId) throw new Error('Yetkisiz');
  await db.posts.delete(id);
  revalidatePath('/posts');
}
```

En önemli kural: **her Server Function herkese açık bir API uç noktasıdır.** Arayüzde yalnızca yazarın gördüğü bir düğmeden çağrılması, başkasının onu doğrudan çağıramayacağı anlamına gelmez. Girdiyi doğrulayın ve yetkiyi her çağrıda denetleyin; tıpkı bir API denetleyicisinde (controller) olduğu gibi.

## Hangi strateji ne zaman?

| Sayfa | Uygun seçim | Neden |
| --- | --- | --- |
| Pazarlama sayfası, blog, dokümantasyon | SSG | İçerik herkes için aynı, nadiren değişir |
| Binlerce ürün sayfası, fiyat saatte bir değişiyor | SSG + ISR (Next.js'te `export const revalidate = 3600`) | Hızlı ve arama motoru dostu; saatlik tazelik yeterli |
| Kişiye özel akış, sepet, hesap sayfası | SSR ya da sunucu bileşenleri + istemci bileşenleri | İçerik kullanıcıya göre değişir |
| Giriş arkasındaki yoğun etkileşimli panel | CSR | Arama motoru umursamaz; uygulama gibi davranması önemli |

Seçimi yaparken dört soru sorulur: İçerik herkes için aynı mı? Ne kadar taze olmalı? Arama motoru önemli mi? Sayfa ne kadar etkileşimli?

## Mülakatta sorulur

- **"SSR ile CSR farkı nedir?"** HTML'in nerede üretildiğini anlatın; SSR'ın ilk ekran ve SEO kazancını, sunucu maliyetini ve hydration'ı söyleyin.
- **"Hydration hatası neden olur, nasıl düzeltirsiniz?"** Sunucu ile tarayıcının ilk render'ı farklıdır. Zaman, rastgelelik ve `window` dalları ilk render'dan çıkarılır; geçersiz HTML iç içeliği düzeltilir.
- **"Server Component ile Client Component farkı nedir?"** Kodun tarayıcıya gidip gitmediği, durum ve effect kullanılabilmesi, veriye doğrudan erişim. `'use client'` bir sınır işaretidir, "yalnızca tarayıcı" demek değildir.
- **"Bir sunucu bileşeninden istemci bileşenine fonksiyon geçebilir misiniz?"** Hayır; props serileştirilebilir olmalıdır. Ya işleyici istemci bileşenine taşınır ya da bir Server Function kullanılır.
- **"Server Action'larda güvenliği nasıl sağlarsınız?"** Herkese açık uç nokta gibi: doğrulama ve her çağrıda yetki denetimi.

## Özet

- CSR, SSR, SSG ve ISR, HTML'in nerede ve ne zaman üretildiğine göre ayrılır; bir uygulama sayfaya göre birden fazlasını kullanabilir.
- Hydration, sunucudan gelen HTML'e olay işleyicilerini bağlar ve aynı ilk render'ı ister.
- Sunucu bileşenlerinin kodu tarayıcıya gitmez; veriyi doğrudan çekebilir ama durum ve effect kullanamaz.
- `'use client'` istemci tarafının giriş kapısıdır; sınırı geçen props serileştirilebilir olmalıdır ve sınır ağacın aşağısına konur.
- Suspense ile akış yavaş kısımları ayırır; bağımsız istekler `Promise.all` ile birlikte başlatılır.
- Her Server Function herkese açık bir uç noktadır: doğrulama ve yetki her çağrıda.
