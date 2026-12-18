---
title: Formlar ve Kullanıcı Girdisi
summary: Kontrollü ve kontrolsüz girdiler, formu göndermek, React 19 form action'ları (useActionState, useFormStatus, useOptimistic), istemcide doğrulama ve ekran okuyucunun da anlayacağı hata mesajları.
level: intermediate
---

Bir frontend uygulamasının büyük kısmı formdur: giriş, kayıt, arama, filtre, ödeme. Mülakatta "kontrollü bileşen nedir?" sorusu neredeyse kesin gelir; ardından genellikle canlı kodlamada küçük bir form yazdırılır. Bu derste girdilerin React'teki iki modelini, formu göndermenin eski ve yeni yolunu, doğrulamayı ve erişilebilirliği ele alıyoruz.

## Kontrollü ve kontrolsüz girdiler

Bir `<input>`'un değeri iki yerden birinde yaşar:

| | Kontrollü | Kontrolsüz |
| --- | --- | --- |
| Değerin sahibi | React durumu | DOM'un kendisi |
| Yazım | `value` + `onChange` | `defaultValue` (onay kutusunda `defaultChecked`) |
| Değeri okumak | Durumdan, her an | Gönderirken `FormData` ya da `ref` ile |
| Her tuşta render | Evet | Hayır |
| Uygun olduğu yer | Anında doğrulama, biçimlendirme, bir alana göre diğerini değiştirme | Basit formlar, çok alanlı büyük formlar |

```tsx
// Kontrollü: ekrandaki değer her zaman durumdur.
const [email, setEmail] = useState('');
<input value={email} onChange={(event) => setEmail(event.target.value)} />;

// Kontrolsüz: DOM değeri tutar; React yalnızca başlangıç değerini verir.
<input name="email" defaultValue="" />;
```

Kontrollü girdinin kuralı basittir: **`value` verirseniz `onChange` de vermelisiniz.** Yalnızca `value` verilen bir girdi salt okunur olur ve React bir uyarı yazar.

İki tuzak mülakatta sık sorulur:

- **Kontrolsüzden kontrollüye geçiş.** `value` önce `undefined`, sonra bir dizgi olursa React, girdinin kontrolsüzken kontrollü hale geldiğini söyler. Başlangıç değeri `useState()` değil `useState('')` olmalıdır.
- **Girdinin değeri her zaman dizgidir.** `type="number"` olsa bile `event.target.value` bir dizgidir (`"42"`, boşsa `""`). Sayıya çevirmek ve boş değeri ayrıca ele almak sizin işinizdir.

## Formu göndermek

Klasik yol, formun `onSubmit` olayını yakalamaktır:

```tsx
function SearchForm({ onSearch }: { onSearch: (query: string) => void }) {
  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); // Tarayıcının sayfayı yeniden yüklemesini durdurur.
    const data = new FormData(event.currentTarget);
    onSearch(String(data.get('query') ?? ''));
  }

  return (
    <form onSubmit={handleSubmit}>
      <input name="query" />
      <button type="submit">Ara</button>
    </form>
  );
}
```

Bu örnekte girdi kontrolsüzdür: değer yalnızca gönderirken `FormData` ile okunur. Alanların `name` özelliği bu yüzden önemlidir.

Gönderim sırasında üç durumu yönetmek gerekir: **bekliyor** (düğme tekrar tıklanmasın), **hata** (sunucunun mesajı gösterilsin) ve **başarı** (form temizlensin ya da kullanıcı yönlendirilsin). Bunları elle `useState` ile tutmak mümkündür. React 19 ise bu işi formun kendisine taşıyan bir model getirir.

## React 19: form action'ları

React 19'da `<form>`'un `action` özelliğine bir **fonksiyon** verilebilir. React gönderimi yakalar, `preventDefault`'u kendisi çağırır ve fonksiyona formun `FormData`'sını verir. Fonksiyon başarıyla biterse kontrolsüz alanları da sıfırlar.

**`useActionState`** gönderimin sonucunu ve bekleme durumunu tutar:

```tsx
type State = { error?: string; saved?: boolean };

async function saveProfile(previous: State, formData: FormData): Promise<State> {
  const name = String(formData.get('name') ?? '').trim();
  if (name.length < 2) return { error: 'Ad en az iki karakter olmalı.' };
  const response = await fetch('/api/profile', { method: 'PUT', body: formData });
  return response.ok ? { saved: true } : { error: 'Kaydedilemedi, tekrar deneyin.' };
}

function ProfileForm() {
  const [state, formAction, isPending] = useActionState(saveProfile, {});
  return (
    <form action={formAction}>
      <input name="name" defaultValue="" />
      {state.error && <p role="alert">{state.error}</p>}
      <button disabled={isPending}>{isPending ? 'Kaydediliyor...' : 'Kaydet'}</button>
    </form>
  );
}
```

Action fonksiyonu ilk parametre olarak **bir önceki durumu** alır; dönüş değeri yeni durum olur. Bu yüzden imzası `(önceki, formData) => yeni` biçimindedir.

**`useFormStatus`** (`react-dom`'dan gelir) bir formun gönderilip gönderilmediğini **o formun içindeki** bir bileşene söyler. Tasarım sistemindeki ortak bir "Gönder" düğmesi böylece prop almadan bekleme durumunu bilir:

```tsx
function SubmitButton({ children }: { children: React.ReactNode }) {
  const { pending } = useFormStatus();
  return <button disabled={pending}>{children}</button>;
}
```

Dikkat: `useFormStatus` yalnızca kendisini çağıran bileşenin **üstündeki** `<form>`'u izler. Formu render eden bileşenin kendisinde çağrılırsa hiçbir form izlemez ve `pending` hep `false` kalır.

**`useOptimistic`** sunucu yanıtı gelmeden ekranı güncellemek içindir: beğeni sayısı, sohbet mesajı, listeye eklenen öğe. Action sürerken geçici değer gösterilir; action bitince React gerçek duruma döner. Sunucu hata verirse iyimser değer kendiliğinden kaybolur.

```tsx
const [optimisticTodos, addOptimistic] = useOptimistic(todos, (current, text: string) => [
  ...current,
  { id: -1, text, pending: true },
]);
```

## Doğrulama

Doğrulama üç katmanda yapılabilir; hepsinin rolü farklıdır:

| Katman | Örnek | Amacı |
| --- | --- | --- |
| Tarayıcının kendisi | `required`, `type="email"`, `minLength`, `pattern` | JavaScript yazmadan temel kurallar |
| İstemci kodu | Kendi fonksiyonunuz ya da Zod şeması | Anında ve anlaşılır geri bildirim |
| Sunucu | API'deki doğrulama | **Güvenlik.** İstemci atlanabilir |

İstemci doğrulaması kullanıcı deneyimi içindir; isteği doğrudan API'ye gönderen biri onu hiç çalıştırmaz. Sunucu her zaman yeniden doğrular ve hatalarını formun gösterebileceği biçimde döndürür.

İyi bir doğrulama fonksiyonu **saf** olur: değerleri alır, alan adından mesaja giden bir nesne döndürür. Boş nesne "geçerli" demektir. Böyle bir fonksiyon React'ten bağımsızdır, kolayca test edilir ve sunucuda da kullanılabilir.

Ne zaman doğrulamalı? Her tuş vuruşunda hata göstermek, kullanıcı daha yazmayı bitirmeden onu suçlar. Yaygın ve iyi bir düzen şudur:

1. İlk hata **alandan çıkınca** (`onBlur`) ya da **gönderince** gösterilir.
2. Hata göründükten sonra alan her değişiklikte yeniden doğrulanır; düzelince hata hemen kaybolur.
3. Gönderimde hata varsa odak **ilk hatalı alana** taşınır.

Büyük formlarda React Hook Form ve Zod bu düzeni hazır verir; ayrıntısı "Durum Yönetimi ve Veri Çekme" dersindedir.

## Erişilebilir form

Hatayı yalnızca kırmızı kenarlıkla göstermek, renkleri ayırt edemeyen ve ekran okuyucu kullanan kişiler için hiçbir şey göstermemek demektir. Erişilebilir bir alanın dört parçası vardır:

```tsx
function EmailField({ error }: { error?: string }) {
  const id = useId();
  const errorId = `${id}-error`;
  return (
    <div>
      <label htmlFor={id}>E-posta</label>
      <input
        id={id}
        name="email"
        type="email"
        autoComplete="email"
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : undefined}
      />
      {error && <p id={errorId}>{error}</p>}
    </div>
  );
}
```

- **`<label htmlFor>`**: alanın adını verir. Yer tutucu metin (`placeholder`) etiket yerine geçmez; yazmaya başlayınca kaybolur.
- **`aria-invalid`**: alanın hatalı olduğunu bildirir.
- **`aria-describedby`**: hata metnini alana bağlar. Ekran okuyucu alana gelince mesajı da okur.
- **`useId`**: sayfada aynı bileşenden birden fazla olsa da benzersiz kimlik üretir; sunucuda ve istemcide aynı değeri verdiği için sunucu render'ında da güvenlidir.

`autoComplete` doğru verildiğinde tarayıcı ve parola yöneticileri alanı doldurabilir. Gönder düğmesini form geçersizken devre dışı bırakmak ise çoğu zaman kötü bir fikirdir: kullanıcı neyin eksik olduğunu öğrenemez. Düğme açık kalsın, gönderimde hatalar gösterilsin.

## Mülakatta sorulur

- **"Kontrollü bileşen nedir, ne zaman kontrolsüz tercih edersiniz?"** Değerin sahibini söyleyin: kontrollüde React durumu, kontrolsüzde DOM. Anında tepki gereken alanlar kontrollü; yalnızca gönderimde okunan basit formlar kontrolsüz.
- **"Bu girdi neden yazdırmıyor?"** Büyük olasılıkla `value` var ama `onChange` yok ya da `onChange` durumu güncellemiyor.
- **"Formun gönderim durumunu nasıl yönetirsiniz?"** `isPending` ile çift gönderimi engelleyin, hatayı alanın yanında ya da `role="alert"` ile gösterin. React 19'da `useActionState` ve `useFormStatus` bu işi hazır yapar.
- **"Doğrulamayı nerede yaparsınız?"** Hem istemcide (deneyim) hem sunucuda (güvenlik). Yalnızca istemcide yapmak bir güvenlik açığıdır.
- **"Erişilebilir hata mesajı nasıl olur?"** Etiket, `aria-invalid`, `aria-describedby` ve gönderimde ilk hatalı alana odak.

## Özet

- Kontrollü girdide değer React durumundadır (`value` + `onChange`); kontrolsüzde DOM'dadır (`defaultValue`, gönderirken `FormData`).
- Başlangıç değeri `undefined` olmamalı; girdinin değeri her zaman dizgidir.
- React 19'da form `action`'ı bir fonksiyon alır. `useActionState` sonucu ve bekleme durumunu, `useFormStatus` formun içindeki bileşenlere bekleme durumunu, `useOptimistic` geçici sonucu verir.
- Doğrulama fonksiyonu saf olsun; istemci deneyim için, sunucu güvenlik için doğrular.
- Hata rengin ötesinde de anlaşılmalı: etiket, `aria-invalid`, `aria-describedby`, ilk hatalı alana odak.
