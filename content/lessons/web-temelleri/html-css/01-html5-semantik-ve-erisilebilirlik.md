---
title: HTML5 Semantik ve Erişilebilirlik
summary: Belge iskeleti, semantik öğeler ve başlık hiyerarşisi, yerleşik doğrulamalı formlar, responsive görseller ve medya, ARIA'nın ilk kuralı, klavye erişimi ve renk kontrastı, script yükleme (defer, async, module) ve SEO temelleri.
minutes: 22
level: beginner
---

İlanlarda "HTML5" tek kelimeyle geçer, ama mülakatta sorulan şey etiket ezberi değildir: "Bu sayfayı ekran okuyucu, yalnızca klavye kullanan biri ve arama motoru nasıl görür?" HTML sayfanın **anlamını** taşır; görünüş CSS'in, davranış JavaScript'in işidir. Anlamı doğru kurmak erişilebilirliği, SEO'yu ve bakımı aynı anda kolaylaştırır.

## Belge iskeleti

```html
<!DOCTYPE html>
<html lang="tr">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Siparişlerim | Mağaza</title>
  <meta name="description" content="Siparişlerinizi takip edin, iade ve iptal işlemlerini yapın.">
  <link rel="stylesheet" href="/styles.css">
  <script src="/app.js" defer></script>
</head>
<body>
  ...
</body>
</html>
```

- **`<!DOCTYPE html>`** tarayıcıyı **standart moda** sokar. Yazılmazsa tarayıcı eski sayfalarla uyum için **quirks mode**'a geçer; kutu modeli ve bazı yerleşim kuralları eski, tutarsız davranışla çalışır.
- **`lang`** ekran okuyucunun doğru telaffuzu seçmesini, tarayıcının çeviri önermesini ve tireleme gibi dil kurallarını belirler.
- **`charset`** belgenin en başında olmalıdır (ilk 1024 bayt içinde); yoksa Türkçe karakterler bozulabilir.
- **`viewport`** olmadan mobil tarayıcılar sayfayı geniş bir masaüstü sayfası gibi çizip küçültür. Ayrıntısı responsive dersinde.

## Semantik öğeler

`<div>` ve `<span>` anlam taşımaz; yalnızca gruplama içindir. Semantik öğeler ise tarayıcıya ve yardımcı teknolojilere içeriğin **rolünü** söyler:

| Öğe | Anlamı | Örtük ARIA rolü |
| --- | --- | --- |
| `<header>` | Sayfanın ya da bir bölümün giriş kısmı: logo, başlık | Sayfa düzeyindeyse `banner` |
| `<nav>` | Ana gezinme bağlantıları | `navigation` |
| `<main>` | Sayfanın asıl içeriği; sayfada görünür yalnızca bir tane | `main` |
| `<article>` | Kendi başına anlamlı, tek başına paylaşılabilecek içerik: blog yazısı, ürün kartı, yorum | `article` |
| `<section>` | Başlığı olan tematik bir bölüm | Erişilebilir adı varsa `region` |
| `<aside>` | Ana içerikle dolaylı ilgili kısım: kenar çubuğu, ilgili bağlantılar | `complementary` |
| `<footer>` | Sayfanın ya da bölümün alt kısmı: telif, iletişim | Sayfa düzeyindeyse `contentinfo` |

```html
<body>
  <header>
    <a href="/" class="logo">Mağaza</a>
    <nav aria-label="Ana menü">
      <ul>
        <li><a href="/urunler">Ürünler</a></li>
        <li><a href="/siparisler" aria-current="page">Siparişlerim</a></li>
      </ul>
    </nav>
  </header>

  <main>
    <h1>Siparişlerim</h1>
    <article>
      <h2>Sipariş #1042</h2>
      <p>3 ürün · <time datetime="2026-11-28">28 Kasım</time></p>
    </article>
  </main>

  <aside>
    <h2>Yardım</h2>
    ...
  </aside>

  <footer>© Mağaza</footer>
</body>
```

Neden önemli:

- Ekran okuyucu kullanıcıları landmark'lar ve başlıklar arasında kısayollarla atlar. Her şey `div` ise sayfa düz bir metin yığınıdır.
- Arama motorları asıl içeriği ve yapıyı daha kolay anlar.
- Kod okunur hale gelir: `<div class="header">` yerine `<header>`.

`article`, `section` ve `div` ayrımı: içerik başka bir sitede tek başına anlamlıysa `article`; bir başlık altında bir konuyu gruplayan bölümse `section`; yalnızca stil ya da düzen için sarmalıyorsanız `div`.

## Başlık hiyerarşisi

- `h1`–`h6` bir **içindekiler tablosu** gibi okunmalıdır. Düzey atlamayın (`h2`'den sonra `h4` gelmez).
- Başlık düzeyini görünüşe göre seçmeyin; boyutu CSS belirler. "Küçük görünsün diye `h4`" yanlıştır.
- Sayfada genellikle tek bir `h1` olur ve sayfanın konusunu söyler.
- HTML5 spesifikasyonunda bir zamanlar her `section` içinde yeniden `h1` kullanmaya izin veren bir "outline algoritması" vardı, ama tarayıcılar ve ekran okuyucular bunu hiç uygulamadı ve spesifikasyondan kaldırıldı. Düzeyleri her zaman açıkça, doğru sırayla verin.

## Formlar ve yerleşik doğrulama

```html
<form action="/kayit" method="post">
  <label for="email">E-posta</label>
  <input id="email" name="email" type="email" autocomplete="email" required>

  <label for="phone">Telefon</label>
  <input id="phone" name="phone" type="tel" pattern="05[0-9]{9}"
         aria-describedby="phone-hint">
  <p id="phone-hint">05 ile başlayan 11 haneli numara</p>

  <fieldset>
    <legend>Teslimat</legend>
    <label><input type="radio" name="delivery" value="cargo" checked> Kargo</label>
    <label><input type="radio" name="delivery" value="store"> Mağazadan teslim</label>
  </fieldset>

  <label for="password">Şifre</label>
  <input id="password" name="password" type="password"
         autocomplete="new-password" minlength="8" required>

  <button type="submit">Kayıt ol</button>
</form>
```

Bilinmesi gerekenler:

- **Doğru `type` bedava özellik getirir:** `email` ve `url` biçimi doğrular; `number`, `date`, `range`, `color` özel denetimler sunar; `email` ve `tel` mobilde uygun klavyeyi açar (`tel` biçim doğrulamaz, bu yüzden `pattern` eklenir).
- **Kısıtlar:** `required`, `minlength`/`maxlength`, `min`/`max`/`step`, `pattern`. `pattern` değerin **tamamıyla** eşleşmek zorundadır; `^` ve `$` yazmaya gerek yoktur.
- **Etiket ilişkisi:** `label`'ın `for` değeri girdinin `id`'siyle eşleşmeli ya da girdi `label`'ın içinde olmalıdır. Böylece ekran okuyucu alanın adını okur ve etikete tıklamak alana odaklanır. **`placeholder` etiket değildir:** yazmaya başlayınca kaybolur ve kontrastı düşüktür.
- Radyo düğmesi ve onay kutusu gruplarını `fieldset` + `legend` ile adlandırın.
- `autocomplete` değerleri (`email`, `current-password`, `new-password`, `one-time-code`) tarayıcının ve şifre yöneticisinin alanları doğru doldurmasını sağlar.
- Form içindeki `<button>`'ın varsayılan türü **`submit`**'tir. Formu göndermemesi gereken düğmelere `type="button"` yazın.
- CSS'te `:valid` ve `:invalid` ile durum stillenir. `:invalid`, sayfa açılır açılmaz boş zorunlu alanlara da uyar; kullanıcı alanla etkileşime girdikten sonra eşleşen `:user-invalid` daha iyi bir deneyim verir.
- JavaScript tarafında **Constraint Validation API** vardır: `input.checkValidity()`, `input.validity.valueMissing`, `input.setCustomValidity('...')`. Kendi hata arayüzünüzü yapacaksanız forma `novalidate` ekleyip bu API'yi kullanabilirsiniz.

İstemci doğrulaması kullanıcı deneyimi içindir; isteği tarayıcı dışından göndermek kolaydır. **Sunucu her zaman yeniden doğrular.**

## Medya

```html
<!-- Bilgi taşıyan görsel: alt metin içeriği anlatır -->
<img src="grafik.png" alt="Kasım satışları Ekim'e göre yüzde 12 arttı" width="800" height="450">

<!-- Süs görseli: boş alt, ekran okuyucu atlar -->
<img src="ayrac.svg" alt="">

<!-- Çözünürlüğe göre seçim: tarayıcı ekrana ve piksel yoğunluğuna göre uygun dosyayı indirir -->
<img src="canta-800.jpg"
     srcset="canta-400.jpg 400w, canta-800.jpg 800w, canta-1600.jpg 1600w"
     sizes="(min-width: 1024px) 33vw, 100vw"
     alt="Kırmızı deri sırt çantası" width="800" height="800" loading="lazy">

<!-- Sanat yönetimi: geniş ekranda farklı kırpım -->
<picture>
  <source media="(min-width: 768px)" srcset="kapak-genis.jpg">
  <img src="kapak-dar.jpg" alt="Kış koleksiyonu">
</picture>

<!-- Biçim yedeği: ilk desteklenen source seçilir, img zorunlu son yedektir -->
<picture>
  <source srcset="kapak.avif" type="image/avif">
  <source srcset="kapak.webp" type="image/webp">
  <img src="kapak.jpg" alt="Kış koleksiyonu">
</picture>

<video controls preload="metadata" poster="tanitim.jpg">
  <source src="tanitim.webm" type="video/webm">
  <source src="tanitim.mp4" type="video/mp4">
  <track kind="captions" src="tanitim.tr.vtt" srclang="tr" label="Türkçe">
</video>
```

- Her `img`'de `alt` olmalıdır. Görsel bilgi taşıyorsa bilgiyi anlatın ("resim" kelimesini eklemeyin); yalnızca süsse `alt=""` yazın. `alt` hiç yoksa bazı ekran okuyucular dosya adını okur.
- `width` ve `height`, tarayıcının en-boy oranını görsel inmeden bilmesini sağlar; görsel yüklenince içerik kaymaz (CLS).
- `srcset`'teki `w` tanımlayıcıları dosyaların gerçek genişliğidir; `sizes` görselin ekranda ne kadar yer kaplayacağını söyler. Tarayıcı ikisini cihazın piksel yoğunluğuyla birleştirip seçer. Sabit boyutlu görsellerde `1x`, `2x` tanımlayıcıları yeterlidir.
- `loading="lazy"` ekran dışındaki görselleri erteler. Sayfanın ilk görünen büyük görselini (LCP) tembel yüklemeyin.
- Tarayıcılar sesli videonun kendiliğinden oynamasını genellikle engeller; otomatik oynatma için `autoplay muted playsinline` gerekir. İşitme engelli kullanıcılar için `track` ile altyazı ekleyin.

## Erişilebilirlik

Erişilebilirlik (a11y), ekran okuyucu, yalnızca klavye, ekran büyütme ya da sesli komut kullanan herkesin sayfayı kullanabilmesidir. Ölçüt **WCAG** yönergeleridir; projelerde ve yasal düzenlemelerde genellikle **AA** düzeyi hedeflenir.

### ARIA'nın ilk kuralı

> İhtiyaç duyduğunuz anlamı ve davranışı zaten taşıyan yerel bir HTML öğesi varsa, ARIA eklemek yerine onu kullanın.

ARIA erişilebilirlik ağacına yalnızca **anlam** ekler, **davranış** eklemez. `role="button"` verilen bir `div` ekran okuyucuya "düğme" der ama klavyeyle odaklanmaz, Enter ve Space ile çalışmaz.

```html
<!-- Kötü: odaklanmaz, klavyeyle çalışmaz, rolü yok -->
<div class="btn" onclick="save()">Kaydet</div>

<!-- Elle düzeltmek: rol, odak ve tuş işleme ayrı ayrı gerekir -->
<div class="btn" role="button" tabindex="0" onclick="save()" onkeydown="...">Kaydet</div>

<!-- Doğru: hepsi yerleşik -->
<button type="button" onclick="save()">Kaydet</button>
```

ARIA'nın gerçekten gerektiği yerler: yerel karşılığı olmayan bileşenler (sekmeler, birleşik kutular) ve değişen durum bilgisi.

```html
<button aria-expanded="false" aria-controls="filters">Filtreler</button>
<button aria-label="Sepeti kapat"><svg aria-hidden="true">...</svg></button>
<div role="status">Ürün sepete eklendi</div>   <!-- içeriği değişince ekran okuyucu okur -->
```

Canlı bölge (`role="status"`, `aria-live`) içerik değişmeden **önce** sayfada bulunmalıdır; mesajla birlikte eklenen bölge genellikle okunmaz. Unutmayın: yanlış ARIA, hiç ARIA olmamasından kötüdür.

### Klavye ve odak

- Bütün etkileşimler klavyeyle yapılabilmelidir: Tab ile ileri, Shift+Tab ile geri, Enter/Space ile etkinleştir, Esc ile kapat.
- Eylem için `button`, gezinme için `a href` kullanın. İkisi de odaklanabilir ve doğru tuşlara yanıt verir.
- `tabindex="0"` öğeyi doğal sekme sırasına ekler, `tabindex="-1"` onu yalnızca kodla odaklanabilir yapar (`element.focus()`). **Pozitif `tabindex`'ten kaçının**; sırayı bozar.
- Odak göstergesini kaldırmayın. `outline: none` yazacaksanız yerine görünür bir stil koyun; `:focus-visible` göstergeyi klavyeyle gelindiğinde göstermeyi sağlar.
- Modal açılınca odak içine taşınmalı, modal içinde kalmalı ve kapanınca açan düğmeye dönmelidir. Yerel `<dialog>` öğesi `showModal()` ile açıldığında bunun önemli kısmını kendisi yapar.
- Uzun menülerden sonra içeriğe atlamak için sayfanın başına bir "İçeriğe geç" bağlantısı (skip link) ekleyin.

### Renk ve kontrast

- WCAG AA: normal metin için en az **4.5:1**, büyük metin (yaklaşık 24px, kalınsa yaklaşık 18.5px ve üstü) için **3:1**; düğme kenarı, odak halkası gibi arayüz öğeleri için **3:1**.
- Bilgiyi **yalnızca renkle** vermeyin: hatalı alanı yalnızca kırmızı çerçeveyle değil, metin ve simgeyle de belirtin.
- Kullanıcının tercihlerine saygı gösterin: tarayıcıda yazı boyutunu büyütme, `prefers-reduced-motion`, `prefers-color-scheme`.

Test: DevTools'taki erişilebilirlik ağacı ve kontrast denetimi, Lighthouse ve axe gibi otomatik araçlar ve en önemlisi sayfayı fareye dokunmadan klavyeyle ve bir ekran okuyucuyla (NVDA, VoiceOver) gezmek. Otomatik araçlar sorunların yalnızca bir kısmını yakalar.

## Script yükleme: defer, async, module

Ayrıştırıcı düz bir `<script src>` gördüğünde HTML ayrıştırmayı durdurur, dosyayı indirir, çalıştırır, sonra devam eder. Bu yüzden eskiden scriptler `body`'nin sonuna konurdu.

```html
<script src="a.js"></script>                <!-- ayrıştırmayı bloklar -->
<script src="b.js" defer></script>          <!-- paralel indirir, ayrıştırma bitince sırayla çalışır -->
<script src="c.js" async></script>          <!-- paralel indirir, iner inmez çalışır; sıra garanti değil -->
<script type="module" src="d.js"></script>  <!-- varsayılan olarak defer gibi davranır -->
```

| | İndirme | Ne zaman çalışır | Sıra | Uygun kullanım |
| --- | --- | --- | --- | --- |
| Özniteliksiz | Ayrıştırmayı durdurur | Hemen | Belgedeki sıra | Neredeyse hiç |
| `defer` | Paralel | Ayrıştırma bitince, `DOMContentLoaded`'dan önce | Belgedeki sıra | Uygulama kodu, DOM'a dokunan her şey |
| `async` | Paralel | İner inmez (ayrıştırmayı kısa süre keser) | Garanti yok | Bağımsız scriptler: analitik, reklam |
| `type="module"` | Paralel | `defer` gibi (`async` da eklenebilir) | Belgedeki sıra | Modern ES modülleri |

`defer` ve `async` yalnızca `src`'si olan scriptlerde etkilidir. CSS ise **render'ı bloklar**: stil dosyası inmeden sayfa çizilmez. Kritik stilleri küçük tutun; `<link rel="preload">` ve `<link rel="preconnect">` ile önemli kaynakları erkenden isteyin.

## SEO temelleri

- **`<title>`** ve **`<meta name="description">`**: arama sonucunda görünen başlık ve açıklama. Her sayfada benzersiz ve açıklayıcı olmalıdır.
- **Semantik yapı ve başlıklar**: içeriğin konusunu ve hiyerarşisini anlatır.
- **Anlamlı bağlantı metni**: "buraya tıklayın" yerine "iade koşullarını okuyun". Gezinme için gerçek `<a href>` kullanın; yalnızca `onclick` ile yönlendiren öğeleri arama motoru botları izleyemez.
- **`alt` metinleri** görsel aramada da kullanılır.
- **`<link rel="canonical">`**: aynı içeriğe birden çok URL'den ulaşılıyorsa asıl olanı bildirir.
- **Yapılandırılmış veri** (schema.org sözlüğü, JSON-LD biçimi): ürün, fiyat, puan gibi bilgilerin zengin sonuç olarak gösterilmesini sağlayabilir.
- **`robots.txt`**, **`sitemap.xml`** ve `<meta name="robots" content="noindex">` ile hangi sayfaların taranıp dizinleneceğini yönetin.
- **Open Graph** etiketleri (`og:title`, `og:image`) sosyal medyadaki paylaşım önizlemesi içindir; sıralamayı doğrudan etkilemez.
- **Performans**: Core Web Vitals (LCP, INP, CLS) sıralama sinyallerinden biridir.
- **Tek sayfa uygulamalar**: içerik yalnızca JavaScript ile oluşuyorsa bazı botlar onu göremeyebilir; önemli sayfalar için sunucu tarafında render (SSR) ya da statik üretim daha güvenlidir.

## Mülakatta sorulur

- **"Semantik HTML nedir, neden önemli?"** İçeriğin rolünü anlatan öğeleri kullanmak. Erişilebilirlik (landmark ve başlıklarla gezinme), SEO ve okunabilir kod.
- **"`section`, `article` ve `div` farkı?"** Tek başına anlamlı içerik `article`, başlıklı tematik bölüm `section`, anlamsız sarmalayıcı `div`.
- **"`defer` ile `async` farkı?"** İkisi de paralel indirir. `defer` ayrıştırma bitince belgedeki sırayla çalışır; `async` iner inmez, sırasız çalışır.
- **"Tıklanabilir bir `div`'in nesi yanlış?"** Odaklanmaz, klavyeyle çalışmaz, ekran okuyucuya düğme olduğunu söylemez. `button` kullanırım.
- **"ARIA'nın ilk kuralı nedir?"** Yerel bir öğe işi görüyorsa ARIA değil onu kullan. Yanlış ARIA, hiç ARIA olmamasından kötüdür.
- **"`alt` ne zaman boş bırakılır?"** Görsel yalnızca süsse. Bilgi taşıyorsa o bilgiyi anlatır.
- **"DOCTYPE yazmazsak ne olur?"** Tarayıcı quirks mode'a geçer; kutu modeli ve yerleşim eski davranışla çalışır.
- **"Bir sayfanın erişilebilirliğini nasıl test edersin?"** Klavyeyle gezmek, ekran okuyucu, kontrast denetimi, Lighthouse ve axe. Otomatik araçlar tek başına yetmez.

## Özet

- DOCTYPE standart modu, `lang` dili, `charset` kodlamayı, `viewport` mobil ölçeklemeyi belirler.
- `div` anlam taşımaz; `header`, `nav`, `main`, `article`, `section`, `aside`, `footer` rol taşır. Başlık düzeylerini atlamayın.
- Doğru `type`, `required`, `pattern` ve `label` ile formlar bedava doğrulama ve erişilebilirlik kazanır; sunucu yine doğrular.
- Görsellerde `alt`, `width`/`height`, `srcset`/`sizes`; sanat yönetimi ve biçim yedeği için `picture`.
- Önce yerel öğe, sonra ARIA. Her şey klavyeyle çalışmalı, odak görünmeli, kontrast AA düzeyini karşılamalı.
- Scriptler için `defer` ya da `type="module"`; bağımsız scriptler için `async`.
