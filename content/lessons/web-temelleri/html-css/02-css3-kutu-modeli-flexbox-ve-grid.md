---
title: Kaskad, Kutu Modeli, Flexbox ve Grid
summary: Kaskad, özgüllük ve kalıtım, kutu modeli ve margin çökmesi, display ve position, stacking context ve z-index, Flexbox ve Grid ile düzen, birimler, CSS değişkenleri, performanslı animasyonlar ve sık sorulan CSS mülakat soruları.
minutes: 25
level: intermediate
---

CSS mülakatlarında iki tür soru gelir: "Bu öğe neden burada duruyor?" (kaskad, kutu modeli, konumlandırma) ve "Şu düzeni kur" (Flexbox, Grid). İkisinin cevabı da birkaç temel kurala dayanır. Bu kuralları bilen biri CSS'te deneme yanılmayla değil, gerekçeyle çalışır.

## Kaskad: hangi kural kazanır?

Bir öğeye aynı özellik için birden çok kural uyduğunda tarayıcı sırayla şunlara bakar:

1. **Köken ve önem:** tarayıcı varsayılanı < kullanıcı stili < yazar (sizin) stiliniz. `!important` bu sırayı tersine çevirir.
2. **Satır içi stil:** `style="..."` niteliği, seçicili kuralların hepsini yener.
3. **Katmanlar (`@layer`):** sonra tanımlanan katman kazanır; katmana konmamış stiller katmanlıların hepsini yener.
4. **Özgüllük** (specificity).
5. **Kaynak sırası:** her şey eşitse sonra yazılan kazanır.

```css
@layer base, components;            /* katman sırası burada belirlenir */

@layer components {
  .button { background: navy; }     /* kazanır: katman sırası özgüllükten önce gelir */
}

@layer base {
  #save { background: gray; }
}
```

### Özgüllük

Özgüllük üç sütunlu bir sayıdır: **(ID, sınıf, tür)**.

| Seçici parçası | Sütun |
| --- | --- |
| `#id` | ID |
| `.class`, `[type="text"]`, `:hover` ve `:focus` gibi sözde sınıflar | Sınıf |
| `div`, `a` gibi tür seçiciler ve `::before` gibi sözde öğeler | Tür |
| `*`, birleştiriciler (`>`, `+`, `~`, boşluk), `:where()` | Sayılmaz |

```css
a                          /* (0, 0, 1) */
.nav a                     /* (0, 1, 1) */
ul li.active a:hover       /* (0, 2, 3) */
#menu .item                /* (1, 1, 0) */
input[type="email"]:focus  /* (0, 2, 1) */
:is(#a, .b) p              /* (1, 0, 1): :is en özgül argümanın değerini alır */
:where(#a, .b) p           /* (0, 0, 1): :where her zaman 0 */
```

Karşılaştırma soldan sağa, sütun sütun yapılır: **bir ID, istediğiniz kadar sınıfı yener**; on bir sınıf bile bir ID'yi geçemez. `:is()`, `:not()` ve `:has()` kendileri sayılmaz, argümanlarından en özgül olanın değerini alır.

Pratik kurallar: stil için ID seçici kullanmayın, özgüllüğü düşük ve düz tutun (BEM gibi tek sınıflı adlandırma bunu sağlar), `!important`'ı yardımcı sınıflar ve üçüncü parti stilleri ezmek dışında kullanmayın.

### Kalıtım

Bazı özellikler üst öğeden alt öğeye **miras** kalır: çoğunlukla metinle ilgili olanlar (`color`, `font-family`, `font-size`, `line-height`, `text-align`, `visibility`, `cursor`). Kutuyla ilgili olanlar miras kalmaz (`margin`, `padding`, `border`, `background`, `width`, `display`).

Anahtar kelimeler: `inherit` (üstten al), `initial` (özelliğin spesifikasyondaki başlangıç değeri), `unset` (miras kalan özellikte `inherit`, kalmayanda `initial`), `revert` (tarayıcının varsayılan stiline dön). Form öğeleri tarayıcı stilleri yüzünden yazı tipini miras almaz; çoğu reset'te `button, input { font: inherit; }` bu yüzden vardır.

## Kutu modeli

Her öğe bir kutudur. İçten dışa: **içerik → padding → border → margin**.

```css
.card {
  width: 300px;
  padding: 20px;
  border: 1px solid #ddd;
}
/* content-box (varsayılan): görünen genişlik 300 + 2*20 + 2*1 = 342px */
/* border-box: görünen genişlik 300px, içerik 300 - 40 - 2 = 258px */

*, *::before, *::after {
  box-sizing: border-box;
}
```

Varsayılan `content-box`'ta `width` yalnızca içeriğin genişliğidir; padding ve border üstüne eklenir. `border-box`'ta `width` border dahil kutunun tamamıdır. Hesap kolaylaştığı için neredeyse her projede yukarıdaki kural bulunur. Margin iki durumda da genişliğe dahil değildir.

### Margin çökmesi

Blok öğelerin **dikey** margin'leri bazı durumlarda toplanmaz, **büyük olanına** çöker:

```css
h2 { margin-bottom: 24px; }
p  { margin-top: 16px; }
/* Arka arkaya geldiklerinde aradaki boşluk 40px değil, 24px'tir */
```

Üç durumda olur: komşu kardeşler arasında; üst öğe ile ilk ya da son çocuğu arasında (aralarında border, padding ya da içerik yoksa çocuğun margin'i üst öğenin dışına "taşar"); içi boş bir blokta kendi üst ve alt margin'i arasında.

Olmadığı yerler: yatay margin'ler, Flexbox ve Grid öğeleri, float'lar, mutlak konumlu öğeler ve yeni bir blok biçimlendirme bağlamı (BFC) kuran üst öğe ile çocukları arasında (`display: flow-root`, `overflow: hidden` gibi). Düzenler Flexbox ya da Grid ve `gap` ile kurulduğunda çökme derdi büyük ölçüde ortadan kalkar.

## display ve position

| `display` | Davranış |
| --- | --- |
| `block` | Satırın tamamını kaplar, alt alta dizilir; `width`/`height` uygulanır |
| `inline` | Metin gibi akar; `width`/`height` yok sayılır, dikey margin yerleşimi etkilemez |
| `inline-block` | Satır içinde akar ama boyut ve margin kabul eder |
| `flex` / `grid` | Çocukları için Flexbox ya da Grid düzeni kurar |
| `none` | Öğe hiç çizilmez, yer kaplamaz, erişilebilirlik ağacından da çıkar |

Sık sorulan fark: `display: none` yer kaplamaz; `visibility: hidden` görünmez ama yerini korur (ikisi de ekran okuyucudan gizlenir); `opacity: 0` görünmez ama yerini korur, tıklanabilir ve ekran okuyucu tarafından okunur.

`position` değerleri:

- **`static`** (varsayılan): normal akış. `top`/`left` etkisizdir; `z-index` de etkisizdir (Flex ve Grid öğeleri hariç).
- **`relative`**: normal yerinde kalır ve yeri korunur; `top`/`left` onu görsel olarak kaydırır. Asıl kullanımı içindeki `absolute` öğeler için **referans** olmaktır.
- **`absolute`**: akıştan çıkar; konumu, `position`'ı `static` olmayan en yakın ataya göre hesaplanır (yoksa ilk kapsayan bloğa, pratikte sayfanın başına).
- **`fixed`**: akıştan çıkar, görünüm alanına (viewport) göre sabit kalır, kaydırmayla hareket etmez. Tuzak: bir atasında `transform`, `filter` ya da `perspective` varsa o ataya göre konumlanır.
- **`sticky`**: kaydırma eşiğine (`top: 0` gibi) gelene kadar normal akışta durur, sonra yapışır, ama yalnızca **üst öğesinin sınırları içinde**. Çalışmıyorsa genellikle ya eşik (`top`) verilmemiştir ya da bir atada `overflow: hidden/auto` vardır (yapışma o kutuya göre olur).

```css
.card { position: relative; }
.card .badge {
  position: absolute;
  top: 8px;
  right: 8px;              /* .card'ın sağ üst köşesine göre */
}

.table-header {
  position: sticky;
  top: 0;                  /* kaydırırken üstte yapışık kalır */
}
```

## Stacking context ve z-index

`z-index` yalnızca **aynı stacking context** içindeki öğeleri sıralar. Bir stacking context, içindeki her şeyi üst bağlama tek bir katman gibi yerleştirir; içindeki öğe `z-index: 9999` olsa bile bağlamının dışına çıkamaz.

Stacking context oluşturan başlıca durumlar:

- Kök öğe (`html`)
- `position` `relative` ya da `absolute` iken `z-index`'in `auto` dışında bir değer alması
- `position: fixed` ya da `sticky`
- `z-index`'i `auto` olmayan Flex ve Grid öğeleri
- `opacity` 1'den küçük, `transform`, `filter`, `isolation: isolate` ya da bunlardan biri için `will-change`

```html
<header style="position: relative; z-index: 2">...</header>
<div class="content" style="position: relative; z-index: 1">
  <div class="modal" style="position: fixed; z-index: 9999">...</div>   <!-- yine header'ın altında kalır -->
</div>
```

Modal, `z-index: 1` olan `.content` bağlamının içinde hapsolmuştur; dışarıdan bakıldığında bütün `.content` 1'dir ve 2'nin altında kalır. Çözümler: modalı DOM'da `body`'nin doğrudan çocuğu yapmak (React'te portal), gereksiz stacking context'leri kaldırmak ya da bileşen sınırında `isolation: isolate` ile bağlamı bilinçli kurmak. `showModal()` ile açılan `<dialog>` ve popover'lar tarayıcının üst katmanında (top layer) çizildiği için bu sorundan etkilenmez.

## Flexbox

Flexbox **tek boyutlu** düzendir: öğeleri bir eksen boyunca dizer.

- **Ana eksen** `flex-direction` ile belirlenir (varsayılan `row`: yatay). `justify-content` ana eksende hizalar.
- **Çapraz eksen** ona diktir. `align-items` çapraz eksende hizalar (varsayılan `stretch`).
- `flex-direction: column` yapınca eksenler yer değiştirir: artık `justify-content` dikeyi yönetir.

```css
.toolbar {
  display: flex;
  align-items: center;
  gap: 12px;
}
.toolbar .search { flex: 1; }          /* kalan bütün yeri kaplar */
.toolbar .logo   { flex: none; }       /* büyümez, küçülmez */

.cards {
  display: flex;
  flex-wrap: wrap;                     /* sığmayan alt satıra geçer */
  gap: 16px;
}
.cards > * { flex: 1 1 240px; }        /* 240px'ten başla, yer varsa büyü */
```

`flex` kısaltması `flex-grow flex-shrink flex-basis` demektir:

| Yazım | Açılımı | Anlamı |
| --- | --- | --- |
| Varsayılan | `0 1 auto` | Büyümez, gerekirse küçülür, boyutu içeriğe göre |
| `flex: 1` | `1 1 0%` | Boş yeri eşit paylaşır; içerikten bağımsız eşit sütunlar |
| `flex: auto` | `1 1 auto` | Büyür ama önce içerik boyutunu alır; sütunlar eşit olmayabilir |
| `flex: none` | `0 0 auto` | Sabit, içerik boyutunda |

Yaygın tuzak: flex öğelerinin varsayılan `min-width` değeri `auto`'dur, yani içeriklerinden küçük olamazlar. Uzun bir URL ya da `white-space: nowrap` metin kapsayıcıyı taşırır. Çözüm öğeye `min-width: 0` vermektir (sütun yönünde `min-height: 0`).

```css
.center {
  display: flex;
  justify-content: center;   /* ana eksende: yatay */
  align-items: center;       /* çapraz eksende: dikey */
}
```

## Grid

Grid **iki boyutlu** düzendir: satırları ve sütunları birlikte tanımlar.

```css
.layout {
  display: grid;
  grid-template-columns: 240px 1fr;            /* sabit kenar çubuğu, kalan yer içerik */
  grid-template-rows: auto 1fr auto;
  grid-template-areas:
    "header  header"
    "sidebar main"
    "footer  footer";
  min-height: 100dvh;
  gap: 16px;
}
.layout > header { grid-area: header; }
.layout > aside  { grid-area: sidebar; }
.layout > main   { grid-area: main; }
.layout > footer { grid-area: footer; }

.gallery {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
  gap: 16px;
}
```

- **`fr`** boş alanın bir payıdır: `1fr 2fr` kalan yeri 1'e 2 böler. `1fr` aslında `minmax(auto, 1fr)` demektir, yani sütun içeriğinden dar olamaz; uzun içerik sütunu genişletiyorsa `minmax(0, 1fr)` yazın.
- **`repeat(3, 1fr)`** üç eşit sütun üretir.
- **`minmax(200px, 1fr)`** en az 200px, en fazla bir pay demektir.
- **`grid-column: 1 / -1`** öğeyi ilk çizgiden son çizgiye, satırın tamamına yayar.
- **`grid-template-areas`** düzeni görsel bir harita gibi yazar; responsive düzende çoğu zaman yalnızca bu haritayı değiştirmek yeterlidir.

### auto-fill ile auto-fit

İkisi de "sığdığı kadar sütun" üretir. Fark, öğeler bir satırı doldurmaya yetmediğinde görünür:

- **`auto-fill`** boş sütunları **korur**: 2 öğe varsa ve 5 sütun sığıyorsa öğeler yaklaşık 200px kalır, sağda boşluk olur.
- **`auto-fit`** boş sütunları **sıfıra indirir**: 2 öğe kalan yeri paylaşıp genişler.

Her zaman çok öğeli listelerde fark görünmez. Az öğede de kart genişliği tutarlı kalsın istiyorsanız `auto-fill`, öğeler satırı doldursun istiyorsanız `auto-fit`.

### Flexbox mı Grid mi?

| | Flexbox | Grid |
| --- | --- | --- |
| Boyut | Tek eksen | İki eksen |
| Yaklaşım | İçerikten dışa: boyutları öğeler belirler | Düzenden içe: ızgarayı kapsayıcı belirler |
| Tipik kullanım | Araç çubuğu, menü, düğme grubu, öğeleri hizalamak | Sayfa iskeleti, kart ızgarası, form düzeni |

İkisi rakip değildir: sayfa iskeleti Grid, içindeki bileşenler Flexbox olabilir. Satırlar ve sütunlar birlikte hizalanmalıysa Grid seçin.

## Birimler

| Birim | Neye göre | Not |
| --- | --- | --- |
| `px` | CSS pikseli | Cihaz pikseli değildir; yüksek DPI ekranda bir CSS pikseli birden çok cihaz pikseline karşılık gelir |
| `em` | Öğenin kendi `font-size`'ı (`font-size`'ın kendisinde üst öğeninki) | İç içe kullanımda katlanır |
| `rem` | Kök (`html`) öğenin `font-size`'ı | Kullanıcının tarayıcı yazı boyutu ayarına uyar; yazı boyutu için iyi varsayılan |
| `%` | Genellikle kapsayan blok | Dikey `padding`/`margin` yüzdesi bile **genişliğe** göredir |
| `vw` / `vh` | Görünüm alanının %1'i | Mobilde `100vh`, açılıp kapanan adres çubuğu yüzünden görünür alandan uzun olabilir |
| `svh` / `lvh` / `dvh` | Küçük, büyük ve dinamik görünüm alanı | Tam ekran bölümler için `100dvh` ya da `100svh` |
| `ch` | "0" karakterinin genişliği | Okunabilir satır uzunluğu: `max-width: 65ch` |

```css
html { font-size: 100%; }                 /* kullanıcının ayarı, genellikle 16px */
.card { padding: 1.5rem; }
.card h3 { font-size: 1.25rem; margin-bottom: 0.5em; }   /* margin başlığın kendi boyutuna göre */
```

## Özel özellikler (CSS değişkenleri)

```css
:root {
  --color-primary: #2563eb;
  --space: 1rem;
}
[data-theme="dark"] {
  --color-primary: #60a5fa;           /* aynı ad, karanlık temada farklı değer */
}
.button {
  background: var(--color-primary);
  padding: calc(var(--space) / 2) var(--space);
  border-radius: var(--radius, 4px);  /* --radius tanımsızsa 4px */
}
```

Sass değişkenlerinden farkı: Sass değişkeni derleme anında sabit bir değere dönüşür; özel özellik ise **çalışma anında** yaşar, kaskada ve kalıtıma uyar, bir alt ağaçta yeniden tanımlanabilir ve JavaScript ile değiştirilebilir (`element.style.setProperty('--space', '2rem')`). Tema geçişleri ve tasarım token'ları için temel araçtır.

## Geçişler, animasyonlar ve performans

```css
.button {
  transition: background-color 150ms ease, transform 150ms ease;
}
.button:hover { transform: translateY(-2px); }

@keyframes fade-in {
  from { opacity: 0; transform: translateY(8px); }
  to   { opacity: 1; transform: none; }
}
.toast { animation: fade-in 200ms ease-out both; }

@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after {
    animation-duration: 0.01ms !important;
    transition-duration: 0.01ms !important;
  }
}
```

Tarayıcı bir değişikliği ekrana yansıtırken kabaca şu adımları izler: **stil → layout (yerleşim) → paint (boyama) → composite (katmanları birleştirme)**.

- `width`, `height`, `top`, `left`, `margin` değiştirmek **layout**'u yeniden tetikler; en pahalısıdır ve başka öğeleri de etkileyebilir.
- `color`, `background`, `box-shadow` **paint** tetikler.
- `transform` ve `opacity` çoğu durumda yalnızca **composite** adımında işlenir ve GPU'da akıcı çalışır.

Bu yüzden hareket için `left` yerine `transform: translate()`, belirip kaybolma için `opacity` kullanın. `will-change: transform`'u yalnızca gerçekten canlandırılacak öğelere ve tutumlu ekleyin; her katman bellek harcar. `transition: all` yazmayın; istemediğiniz özellikler de canlandırılır. Hareket hassasiyeti olan kullanıcılar için `prefers-reduced-motion`'a saygı gösterin.

## Mülakatta sorulur

- **"Bir div'i yatay ve dikey nasıl ortalarsın?"** Üst öğeye `display: grid; place-items: center;` ya da `display: flex; justify-content: center; align-items: center;`. Konumlandırmayla: `position: absolute; top: 50%; left: 50%; transform: translate(-50%, -50%);`. Yalnızca yatayda, genişliği belli bir blok için `margin-inline: auto`.
- **"Bu seçicinin özgüllüğü nedir?"** (ID, sınıf, tür) sütunlarını sayın: `#nav ul li.active > a:hover` = (1, 2, 3). Sütunlar soldan karşılaştırılır.
- **"`z-index: 9999` neden işe yaramıyor?"** Öğe konumlu değildir ya da bir atası kendi stacking context'ini oluşturmuştur; `z-index` yalnızca aynı bağlam içinde karşılaştırılır.
- **"`box-sizing: border-box` ne yapar?"** `width`'e padding ve border'ı dahil eder.
- **"`em` ile `rem` farkı?"** `em` öğenin yazı boyutuna göredir ve iç içe katlanır; `rem` yalnızca köke göredir.
- **"`display: none`, `visibility: hidden` ve `opacity: 0` farkı?"** Yer kaplama, tıklanabilirlik ve ekran okuyucu açısından karşılaştırın.
- **"`flex: 1` ne demek?"** `1 1 0%`: büyür, küçülür, temel boyutu sıfırdır; yani boş alan eşit paylaşılır.
- **"Bir animasyonu nasıl akıcı yaparsın?"** `transform` ve `opacity` ile; layout tetikleyen özellikleri canlandırmam.

## Özet

- Kaskad sırası: köken ve önem, satır içi stil, katman, özgüllük, kaynak sırası. Özgüllük (ID, sınıf, tür) soldan karşılaştırılır.
- `box-sizing: border-box` ile `width` kutunun tamamıdır. Dikey margin'ler blok akışta çöker; Flex ve Grid'de çökmez.
- `absolute` en yakın konumlu ataya, `fixed` görünüm alanına göre konumlanır; `sticky` üst öğesinin içinde yapışır.
- `z-index` yalnızca aynı stacking context içinde çalışır; `opacity`, `transform` gibi özellikler yeni bağlam açar.
- Flexbox tek eksen, Grid iki eksen. `flex: 1` = `1 1 0%`; `auto-fit` boş sütunları çökertir, `auto-fill` korur.
- Yazı boyutu için `rem`, tam ekran için `dvh`, temalar için CSS değişkenleri, animasyon için `transform` ve `opacity`.
