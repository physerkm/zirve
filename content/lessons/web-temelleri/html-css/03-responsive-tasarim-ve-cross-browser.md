---
title: Responsive Tasarım ve Cross-Browser Uyumluluk
summary: Mobile-first yaklaşım, media query'ler ve içerik odaklı kırılma noktaları, clamp ile akışkan tipografi, container query'ler, dokunmatik ve yüksek DPI cihazlar, güvenli alanlar, özellik algılama, Autoprefixer ve Browserslist, polyfill ile transpile farkı, test yöntemleri ve Safari'deki tipik farklar.
minutes: 24
level: intermediate
---

Responsive tasarım, tek bir kod tabanının telefondan geniş ekrana her boyutta düzgün çalışmasıdır. Cross-browser uyumluluk ise aynı kodun farklı tarayıcı motorlarında aynı şekilde davranmasıdır. İlanlarda "responsive, cross-browser ve cross-device uyumlu arayüzler" diye birlikte geçerler, çünkü ikisi de aynı soruyu sorar: "Kullanıcının cihazını ve tarayıcısını seçemezsiniz; sayfanız yine de çalışıyor mu?"

## Temel taşlar

Responsive tasarım üç fikre dayanır: **akışkan düzen** (sabit genişlik yerine oranlar), **esnek medya** (görseller kapsayıcısını aşmaz) ve **media query'ler**. Hepsinin ön koşulu viewport meta etiketidir:

```html
<meta name="viewport" content="width=device-width, initial-scale=1">
```

Bu satır olmadan mobil tarayıcılar sayfayı yaklaşık 980px genişliğinde bir masaüstü sayfası gibi çizer ve ekrana sığdırmak için küçültür; dar ekranlar için yazdığınız media query'ler de devreye girmez. `width=device-width` görünüm alanını cihazın CSS piksel genişliğine eşitler. `user-scalable=no` ya da `maximum-scale=1` ile yakınlaştırmayı **kapatmayın**; az gören kullanıcılar için erişilebilirlik sorunudur.

```css
img, video { max-width: 100%; height: auto; }   /* medya kapsayıcısından taşmaz */
```

## Mobile-first ve media query'ler

Önce en küçük ekran için temel stilleri yazın, sonra `min-width` media query'leriyle genişleyen ekranlara katman ekleyin:

```css
/* Temel: tek sütun, her ekranda geçerli */
.products {
  display: grid;
  gap: 1rem;
}

@media (min-width: 40em) {          /* yaklaşık 640px ve üstü */
  .products { grid-template-columns: repeat(2, 1fr); }
}

@media (min-width: 64em) {          /* yaklaşık 1024px ve üstü */
  .products { grid-template-columns: repeat(4, 1fr); }
}
```

Neden mobile-first:

- Mobil cihaz en kısıtlı olanıdır: küçük ekran, zayıf işlemci, değişken ağ. Temeli ona göre kurmak, büyük ekranda geri alınacak stil yazmayı önler.
- İçerik önceliğini zorlar: dar ekranda neyin gerçekten gerekli olduğuna karar verirsiniz.
- `min-width` sorguları üst üste eklenir; `max-width` ile masaüstünden aşağı inmek çoğu zaman bir şeyleri sıfırlamakla uğraşmak demektir.

**Kırılma noktaları içeriğe göre seçilir**, cihaz listesine göre değil: pencereyi daraltın, düzenin bozulduğu yerde (satır çok uzadı, kartlar sıkıştı) bir kırılma noktası ekleyin. Bootstrap'in (576, 768, 992, 1200, 1400px) ya da Tailwind'in (640, 768, 1024, 1280, 1536px) hazır değerleri iyi başlangıç noktalarıdır, kural değildir. Kırılma noktalarını `em` ile yazmak, kullanıcı tarayıcının varsayılan yazı boyutunu büyüttüğünde düzenin de buna uymasını sağlar.

Media Queries Level 4 aralık sözdizimi (`@media (width >= 40em)`) modern tarayıcılarda desteklenir; eski tarayıcıları hedefliyorsanız `min-width` daha güvenlidir. Genişlik dışında sık kullanılan özellikler:

```css
@media (prefers-color-scheme: dark) {
  :root { --bg: #111; --text: #eee; }
}
@media (orientation: landscape) and (max-height: 30em) {
  .hero { min-height: auto; }        /* yan çevrilmiş telefonda dev başlık alanı olmasın */
}
@media print {
  nav, .ads { display: none; }
}
```

## Akışkan tipografi ve boyutlar

```css
h1 {
  font-size: clamp(1.75rem, 1.2rem + 2.5vw, 3rem);   /* en az, tercih edilen, en fazla */
}
.container {
  width: min(100% - 2rem, 70rem);   /* dar ekranda kenarlarda 1rem boşluk, genişte en fazla 70rem */
  margin-inline: auto;
}
```

`clamp(EN_AZ, TERCİH, EN_FAZLA)` değeri iki sınır arasında tutar; ortadaki `vw` içeren ifade ekranla birlikte büyür, böylece birkaç media query yerine tek satır yeterli olur. Tercih edilen değere bir `rem` parçası ekleyin: yalnızca `vw` kullanırsanız kullanıcı yakınlaştırdığında yazı büyümez ve bu, WCAG'nin metni yeniden boyutlandırma ölçütüyle çelişebilir.

Media query'siz, kendiliğinden responsive bir ızgara:

```css
.cards {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 16rem), 1fr));
  gap: 1rem;
}
```

`min(100%, 16rem)` en dar ekranda bile kartın kapsayıcısını taşırmasını engeller.

## Responsive görseller

İlk derste gördüğümüz araçlar burada birleşir:

- **`srcset` + `sizes`:** aynı görselin farklı genişlikleri; tarayıcı ekran boyutuna ve piksel yoğunluğuna göre seçer, telefon 2000px'lik dosyayı indirmez.
- **`<picture>` + `media`:** dar ekranda farklı kırpılmış görsel (sanat yönetimi).
- **`<picture>` + `type`:** AVIF ya da WebP destekleyene yeni biçim, diğerlerine JPEG.
- **`aspect-ratio` ve `object-fit`** ile kutu oranını sabitlemek:

```css
.thumbnail {
  width: 100%;
  aspect-ratio: 4 / 3;
  object-fit: cover;        /* oranı bozmadan kırparak doldurur */
}
```

## Container query'ler

Media query görünüm alanına bakar. Oysa aynı kart bileşeni hem geniş ana içerikte hem dar kenar çubuğunda kullanılabilir. Container query bileşene, **kendi kapsayıcısının** boyutuna göre stil verir:

```css
.card-list {
  container-type: inline-size;     /* bu öğenin genişliği sorgulanabilir */
  container-name: cards;
}

.card { display: grid; gap: 0.5rem; }

@container cards (min-width: 28rem) {
  .card { grid-template-columns: 8rem 1fr; }   /* yeterince yer varsa görsel solda */
}
```

Container query'ler güncel büyük tarayıcıların hepsinde desteklenir; çok eski sürümleri desteklemeniz gerekiyorsa caniuse'a bakın. Kapsayıcıya göre `cqi` (kapsayıcı genişliğinin %1'i) gibi birimler de sunar. Kural: **sayfa düzeni için media query, yeniden kullanılan bileşen için container query.**

## Dokunmatik ve işaretçi

Ekran genişliği giriş yöntemini söylemez: dokunmatik ekranlı dizüstü bilgisayarlar, klavye ve fare bağlanmış tabletler vardır. Bunun yerine **giriş yeteneklerini** sorgulayın:

| Media feature | Anlamı |
| --- | --- |
| `(hover: hover)` | Birincil giriş aracı üzerine gelmeyi (hover) destekler: fare, dokunmatik yüzey |
| `(hover: none)` | Desteklemez: dokunmatik ekran |
| `(pointer: fine)` | Hassas işaretçi: fare |
| `(pointer: coarse)` | Kaba işaretçi: parmak |
| `any-hover`, `any-pointer` | Yalnızca birincil değil, bağlı **herhangi bir** giriş aracı |

```css
/* Hover efektini yalnızca gerçekten hover olan cihazlarda uygula;
   dokunmatikte dokunduktan sonra "yapışık" kalmasın */
@media (hover: hover) {
  .card:hover { box-shadow: 0 4px 12px rgb(0 0 0 / 0.15); }
}

@media (pointer: coarse) {
  .toolbar button { min-width: 44px; min-height: 44px; }
}
```

Önemli bir bilgiyi ya da işlevi yalnızca hover'a bağlamayın (yalnızca üzerine gelince açılan bir menü gibi); dokunmatikte ve klavyede ulaşılamaz olur.

## Cross-device ayrıntılar

- **Dokunma hedefleri:** parmak, fare imlecinden çok daha kalındır. Apple yaklaşık 44×44pt, Material Design 48×48dp önerir; WCAG 2.2 AA en az 24×24 CSS pikseli (ya da yeterli boşluk) ister. Küçük simge düğmelerin tıklanabilir alanını padding ile büyütün.
- **Yüksek DPI ekranlar:** `window.devicePixelRatio` 2 ya da 3 olabilir; 1x görsel bulanık görünür. Fotoğraflar için `srcset`, simge ve logolar için çözünürlükten bağımsız **SVG** kullanın. Gerekirse `@media (min-resolution: 2dppx)`.
- **Güvenli alanlar:** çentikli ve yuvarlak köşeli ekranlarda içerik kenarlara kadar uzatılacaksa viewport etiketine `viewport-fit=cover` eklenir ve kenar boşlukları `env()` ile ayarlanır:

```html
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
```

```css
.bottom-bar {
  position: fixed;
  bottom: 0;
  padding-bottom: max(1rem, env(safe-area-inset-bottom));   /* ekranın alt kenarındaki sistem çubuğunun altında kalmasın */
}
```

- **Dinamik görünüm alanı:** adres çubuğu açılıp kapandıkça görünür yükseklik değişir; tam ekran bölümlerde `100vh` yerine `100dvh` ya da `100svh` kullanın.
- **Ağ ve işlemci:** mobilde büyük JavaScript paketleri ve görseller en büyük maliyettir. Responsive olmak yalnızca düzen değil, yüklenen kaynakların boyutu da demektir.

## Cross-browser: motorlar ve destek

| Motor | Tarayıcılar |
| --- | --- |
| **Blink** | Chrome, Edge, Opera, Samsung Internet ve diğer Chromium tabanlılar |
| **WebKit** | Safari (macOS ve iOS) |
| **Gecko** | Firefox |

iOS'ta Apple'ın kuralları nedeniyle Chrome ve Firefox da uzun süre WebKit motorunu kullanmak zorundaydı (bu kural bazı bölgelerde gevşetildi). Pratik sonuç: **iPhone'daki Chrome çoğu zaman Safari gibi davranır**; masaüstü Chrome'da test etmek iOS'u kapsamaz.

Bir özelliği kullanmadan önce desteğine bakın:

- **caniuse.com:** özelliklerin tarayıcı sürümlerine göre destek tabloları ve küresel kullanım oranları.
- **MDN**'deki uyumluluk tabloları ve **Baseline** etiketi: bir özelliğin bütün büyük tarayıcılarda kullanılabilir olup olmadığını tek bakışta özetler.
- Hangi tarayıcıları destekleyeceğinize ürününüzün **analitik verisine** göre karar verin; bu listeye destek matrisi denir.

### Progressive enhancement ve graceful degradation

- **Progressive enhancement:** herkes için çalışan sağlam bir temelden başlayın (semantik HTML, temel CSS), yeteneği olan tarayıcılara katman katman zenginlik ekleyin. Örnek: form JavaScript olmadan da gönderilir; JavaScript varsa anlık doğrulama ve sayfa yenilemeden gönderim eklenir.
- **Graceful degradation:** tam özellikli deneyimi modern tarayıcılar için kurun, eski tarayıcılarda kabul edilebilir biçimde gerilemesini sağlayın.

Sonuç benzer görünebilir ama yön farklıdır. Progressive enhancement temel işlevin kaybolma riskini baştan ortadan kaldırdığı için genellikle tercih edilir. CSS bu yaklaşıma uygundur: tarayıcı tanımadığı bir özelliği ya da değeri **hata vermeden yok sayar**, böylece önce yedek, sonra modern değer yazılabilir:

```css
.hero {
  height: 100vh;      /* yedek: dvh'yi tanımayan tarayıcılar bunu kullanır */
  height: 100dvh;     /* tanıyanlar bunu */
}
```

Dikkat: virgülle ayrılmış bir seçici listesinde tek bir seçici tanınmazsa **bütün kural** geçersiz olur. Yeni bir sözde sınıfı eski seçicilerle aynı listeye koymayın.

### @supports ile özellik algılama

```css
.gallery { display: flex; flex-wrap: wrap; }       /* yedek */

@supports (display: grid) {
  .gallery {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(12rem, 1fr));
  }
}

@supports not (aspect-ratio: 1) {
  .video { height: 0; padding-top: 56.25%; }      /* eski yöntem: yüzde padding genişliğe göredir, 16:9 */
}

@supports selector(:has(a)) {
  .card:has(img) { padding-top: 0; }              /* :has destekleniyorsa */
}
```

JavaScript'teki karşılığı `CSS.supports('display', 'grid')` ya da `'IntersectionObserver' in window` gibi denetimlerdir. Tarayıcıyı `navigator.userAgent` dizesinden tanımaya çalışmak (**UA sniffing**) kırılgandır: dize yanıltıcı olabilir ve yeni sürümlerde yanlış sonuç verir. **Tarayıcıyı değil özelliği sorgulayın.**

## Araçlar: PostCSS, Autoprefixer, Browserslist

- **PostCSS**, CSS'i eklentilerle dönüştüren bir araçtır (CSS için Babel gibi düşünebilirsiniz). Vite ve Next.js gibi araçlar onu genellikle kendi içinde çalıştırır.
- **Autoprefixer** bir PostCSS eklentisidir: caniuse verisine bakarak hedef tarayıcılarınızın gerektirdiği satıcı öneklerini (`-webkit-`, `-moz-`) otomatik ekler. Önekleri elle yazmazsınız.
- **Browserslist** hedef tarayıcıları tek bir yerde tanımlar; Autoprefixer, Babel'in `preset-env`'i ve başka araçlar aynı listeyi okur. Liste `package.json`'daki `browserslist` alanına ya da `.browserslistrc` dosyasına yazılır; her satır bir sorgudur ve satırlar "veya" ile birleşir:

```text
# .browserslistrc
> 0.5%
last 2 versions
not dead
```

```bash
npx browserslist                       # sorgunun karşılık geldiği tarayıcı sürümlerini listeler
npx update-browserslist-db@latest      # tarayıcı kullanım verisini günceller
```

### Polyfill ile transpile farkı

| | Transpile | Polyfill |
| --- | --- | --- |
| Ne yapar | Yeni **sözdizimini** eskisine çevirir, derleme anında | Eksik **API'yi** çalışma anında JavaScript ile tanımlar |
| Örnek | `?.`, `??`, sınıf alanları, arrow function | `Promise`, `fetch`, `Array.prototype.at`, `structuredClone` |
| Araç | Babel, TypeScript, esbuild, SWC | core-js, tek tek polyfill paketleri |

Sözdizimi polyfill'lenemez: eski bir motor `?.` gördüğünde dosyayı ayrıştıramaz bile, bu yüzden kod derleme anında dönüştürülmelidir. Eksik bir fonksiyon ise çalışma anında tanımlanabilir. Polyfill'ler paket boyutunu büyütür; yalnızca hedef listenizin gerçekten ihtiyaç duyduklarını ekleyin (Browserslist burada da işe yarar).

### Reset ve normalize

Tarayıcıların varsayılan stilleri (margin'ler, başlık boyutları, form öğeleri) birbirinden biraz farklıdır.

- **Reset** (ör. Eric Meyer'in reset'i) hemen her şeyi sıfırlar; temiz bir sayfadan başlarsınız ama başlık ve liste stillerini de yeniden yazarsınız.
- **Normalize.css** yararlı varsayılanları korur, yalnızca tarayıcılar arasındaki tutarsızlıkları düzeltir.
- Bugün yaygın olan, ikisinin arasında duran küçük **modern reset**'lerdir; Bootstrap'in **Reboot**'u da bu türdendir:

```css
*, *::before, *::after { box-sizing: border-box; }
body { margin: 0; line-height: 1.5; }
img, picture, video, svg { display: block; max-width: 100%; }
input, button, textarea, select { font: inherit; }
```

## Test

- **DevTools cihaz modu:** görünüm alanı boyutu, piksel oranı, dokunma olayları, user agent ve ağ hızı simülasyonu. Hızlıdır ama bir **simülasyondur**: Chrome'da iPhone seçmek motoru WebKit yapmaz.
- **Gerçek cihazlar:** dokunma hissi, ekran klavyesinin açılması, kaydırma, performans ve Safari'ye özgü davranışlar ancak gerçek cihazda görülür. Uzaktan hata ayıklama: Android için masaüstü Chrome'da `chrome://inspect`, iOS için Mac'teki Safari Web Inspector.
- **Bulut test servisleri:** BrowserStack, Sauce Labs, LambdaTest gibi servisler, elinizde olmayan gerçek cihaz ve tarayıcı kombinasyonlarına uzaktan erişim verir.
- **Otomatik testler:** Playwright aynı testleri Chromium, Firefox ve WebKit üzerinde çalıştırabilir; görsel regresyon testleri ekran görüntülerini karşılaştırarak düzen bozulmalarını yakalar.

## Safari'de sık karşılaşılan farklar

- **Odaklanınca yakınlaştırma:** iOS Safari, yazı boyutu 16px'ten küçük bir form alanına odaklanınca sayfayı yakınlaştırır. Çözüm yakınlaştırmayı kapatmak değil, form alanlarına en az `16px` (`1rem`) yazı boyutu vermektir.
- **`100vh`:** mobil Safari'de araç çubukları yüzünden görünür alandan uzun olabilir; yedeğiyle birlikte `dvh` ya da `svh` kullanın.
- **Önekler:** bazı özellikler Safari'de uzun süre yalnızca `-webkit-` önekiyle çalıştı (`backdrop-filter` gibi). Autoprefixer'ı doğru hedef listesiyle kullanmak bunu çözer.
- **Form denetimleri:** `date`, `select`, `range` gibi öğelerin görünüşü ve davranışı tarayıcıya göre değişir; tamamen özel bir görünüm gerekiyorsa `appearance: none` ile başlayıp stillenir.
- **Otomatik oynatma:** iOS'ta videonun sayfa içinde kendiliğinden oynaması için `muted` ve `playsinline` gerekir.
- **Güncelleme hızı:** iOS'ta Safari güncellemeleri işletim sistemi güncellemesiyle gelir ve bazı kullanıcılar eski sürümlerde uzun süre kalır. Yeni bir özelliği kullanmadan önce desteklediğiniz en eski iOS sürümünü kontrol edin.

## Mülakatta sorulur

- **"Mobile-first nedir, neden tercih edilir?"** Temel stilleri küçük ekrana yazıp `min-width` ile genişletmek. Önce en kısıtlı cihaz, içerik önceliği, daha az geri alınan stil.
- **"Kırılma noktalarını nasıl seçersin?"** İçeriğin bozulduğu yerde; cihaz listesine göre değil.
- **"Media query ile container query farkı?"** Biri görünüm alanına, diğeri bileşenin kapsayıcısına bakar; yeniden kullanılan bileşenler için container query.
- **"Progressive enhancement ile graceful degradation farkı?"** Temelden yukarı mı, tam deneyimden aşağı mı. Temel işlevi garanti ettiği için progressive enhancement'ı tercih ederim.
- **"Bir özellik bazı tarayıcılarda yoksa ne yaparsın?"** caniuse'a bakarım; CSS'te yedek değer ve `@supports`, JavaScript'te özellik algılama ve gerekirse polyfill. UA sniffing yapmam.
- **"Polyfill ile transpile farkı?"** Sözdizimi derleme anında çevrilir, eksik API çalışma anında tanımlanır.
- **"Autoprefixer hangi öneki ekleyeceğine nasıl karar verir?"** Browserslist'teki hedef tarayıcılara ve caniuse verisine göre.
- **"Sayfa iPhone'da bozuk ama Chrome'un cihaz modunda düzgün; neden?"** Cihaz modu Blink'tir, iPhone'da WebKit çalışır. Gerçek cihazda ya da WebKit'te test ederim; `100vh`, 16px altı form alanlarında yakınlaştırma, eksik önekler ve güvenli alanlar ilk baktığım yerlerdir.

## Özet

- Viewport meta etiketi, akışkan düzen, esnek medya ve media query'ler responsive tasarımın temelidir.
- Mobile-first: temel stiller küçük ekrana, genişleme `min-width` ile; kırılma noktaları içeriğe göre seçilir.
- `clamp()` akışkan tipografi, `auto-fit` + `minmax` media query'siz ızgara, container query bileşen düzeyinde responsive davranış sağlar.
- Ekran boyutunu değil giriş yeteneğini sorgulayın (`hover`, `pointer`); dokunma hedeflerini büyük tutun, güvenli alanları `env()` ile yönetin.
- Tarayıcıyı değil özelliği algılayın: yedek değerler, `@supports`, polyfill. Autoprefixer ve Browserslist önekleri ve hedefleri yönetir.
- Cihaz modu yetmez: gerçek cihazlarda, özellikle iOS Safari'de, ya da bulut test servisleriyle test edin.
