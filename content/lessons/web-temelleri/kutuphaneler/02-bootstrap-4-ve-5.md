---
title: Bootstrap 4 ve 5
summary: Izgara sistemi ve kırılma noktaları, yaygın bileşenler ve JavaScript davranışları, Bootstrap 4 ile 5 arasındaki farklar, Sass ve CSS değişkenleriyle özelleştirme, erişilebilirlik, React ile kullanım, Tailwind karşılaştırması ve geçiş kontrol listesi.
minutes: 20
level: intermediate
---

Bootstrap, kurumsal web uygulamalarında en sık karşılaşılan CSS çatısıdır. Pek çok projede Bootstrap 4 ile 5 yan yana yaşar ve ilanlarda "Bootstrap 4/5" diye birlikte geçmeleri bundandır. Mülakatta sorulanlar genellikle ızgaranın nasıl çalıştığı, iki sürüm arasındaki farklar ve "Bootstrap'ı `!important` yağdırmadan nasıl özelleştirirsin?" sorusudur.

## Bootstrap ne sunar?

- **Reboot:** tarayıcılar arası varsayılan stil farklarını düzelten temel katman.
- **Düzen:** kapsayıcılar (container), 12 sütunlu flexbox ızgarası, kırılma noktaları.
- **Bileşenler:** düğme, kart, form, navbar, modal, dropdown, toast gibi hazır parçalar. Bir kısmı yalnızca CSS'tir, etkileşimli olanların JavaScript eklentisi vardır.
- **Yardımcı sınıflar** (utilities): `mt-3`, `d-flex`, `text-center`, `fw-bold` gibi tek iş yapan sınıflar.
- **Sass kaynakları ve CSS değişkenleri:** temayı derleme anında ya da çalışma anında özelleştirmek için.

CDN'den ya da `npm install bootstrap` ile kurulur. `bootstrap.bundle.min.js`, açılır menü ve ipuçlarının konumlandırması için gereken Popper'ı içinde taşır; `bootstrap.min.js` taşımaz.

## Izgara sistemi

Izgara üç katmandan oluşur: **container** genişliği ve yatay boşluğu belirler, **row** sütunları bir flex satırında toplar, **col** satırın 12 birimini paylaşır.

| Kırılma noktası | Sınıf eki | Geçerli olduğu genişlik |
| --- | --- | --- |
| xs | yok (`col-6`) | < 576px dahil her genişlik |
| sm | `sm` | ≥ 576px |
| md | `md` | ≥ 768px |
| lg | `lg` | ≥ 992px |
| xl | `xl` | ≥ 1200px |
| xxl | `xxl` | ≥ 1400px (yalnızca Bootstrap 5) |

```html
<div class="container">
  <div class="row g-3">
    <div class="col-12 col-md-6 col-lg-4">Ürün 1</div>
    <div class="col-12 col-md-6 col-lg-4">Ürün 2</div>
    <div class="col-12 col-md-6 col-lg-4">Ürün 3</div>
  </div>
</div>
```

Sınıflar **mobile-first**'tür: `col-md-6`, "768px ve **üstünde** 6/12 genişlik" demektir ve daha büyük bir sınıf onu ezene kadar geçerli kalır. Yukarıdaki örnekte ürünler telefonda alt alta, tablette ikişer, masaüstünde üçer dizilir.

- `.col` eşit genişlikli sütunlar, `.col-auto` içeriği kadar genişlik verir. `.row-cols-md-3` satırdaki her çocuğu üçte bire böler.
- `.offset-md-2` sütunu kaydırır, `.order-lg-first` görsel sırayı değiştirir (ekran okuyucu ve sekme sırası DOM sırasını izler).
- `.container` her kırılma noktasında sabit bir azami genişlik alır, `.container-fluid` her zaman %100'dür, `.container-lg` lg'ye kadar %100'dür.
- İç içe ızgara için bir `.col` içine yeni bir `.row` açılır. `.d-none .d-lg-block` gibi görünürlük sınıfları da aynı mobile-first mantığıyla çalışır.

**Gutter** (sütun arası boşluk) sütunlarda yatay iç boşluk, satırda negatif kenar boşluğuyla oluşturulur. Bootstrap 4'te 30px'tir; sınıflarla ayarlanamaz (yalnızca Sass'tan değiştirilebilir), `.no-gutters` ile tamamen kaldırılabilir. Bootstrap 5'te varsayılan `1.5rem`'dir ve satıra verilen `g-*`, `gx-*` (yatay), `gy-*` (dikey) sınıflarıyla 0–5 arasında ayarlanır; `.no-gutters` yerine `.g-0` gelir.

## Yaygın bileşenler ve JavaScript davranışları

**Navbar**, dar ekranda menüyü katlamak için collapse eklentisini kullanır:

```html
<nav class="navbar navbar-expand-lg bg-light">
  <div class="container">
    <a class="navbar-brand" href="/">Zirve</a>
    <button class="navbar-toggler" type="button"
            data-bs-toggle="collapse" data-bs-target="#mainNav"
            aria-controls="mainNav" aria-expanded="false" aria-label="Menüyü aç/kapat">
      <span class="navbar-toggler-icon"></span>
    </button>
    <div class="collapse navbar-collapse" id="mainNav">
      <ul class="navbar-nav ms-auto">
        <li class="nav-item"><a class="nav-link active" aria-current="page" href="/">Ana sayfa</a></li>
        <li class="nav-item"><a class="nav-link" href="/dersler">Dersler</a></li>
      </ul>
    </div>
  </div>
</nav>
```

`navbar-expand-lg`, lg ve üstünde menünün açık, altında katlanmış olmasını sağlar. JavaScript, tıklamada `aria-expanded` değerini de günceller.

**Modal**, `data-bs-toggle="modal"` ile bildirimsel olarak ya da kodla açılır:

```html
<button type="button" class="btn btn-danger" data-bs-toggle="modal" data-bs-target="#confirmModal">Sil</button>

<div class="modal fade" id="confirmModal" tabindex="-1" aria-labelledby="confirmTitle" aria-hidden="true">
  <div class="modal-dialog">
    <div class="modal-content">
      <div class="modal-header">
        <h2 class="modal-title fs-5" id="confirmTitle">Emin misiniz?</h2>
        <button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Kapat"></button>
      </div>
      <div class="modal-body">Bu işlem geri alınamaz.</div>
    </div>
  </div>
</div>
```

```javascript
// Bootstrap 5: jQuery gerekmez
const modalEl = document.getElementById('confirmModal');
const modal = new bootstrap.Modal(modalEl);
modal.show();
modalEl.addEventListener('hidden.bs.modal', () => resetForm());

// Bootstrap 4: jQuery eklentisi
$('#confirmModal').modal('show');
$('#confirmModal').on('hidden.bs.modal', () => resetForm());
```

Olay adları (`show.bs.modal`, `shown.bs.modal`, `hide.bs.modal`, `hidden.bs.modal`) iki sürümde aynıdır; `show` öncesinde, `shown` geçiş animasyonu bittikten sonra tetiklenir. Güncel 5.x sürümlerinde aynı öğe için ikinci bir örnek oluşturmamak adına `bootstrap.Modal.getOrCreateInstance(el)` kullanılabilir.

**Card** yalnızca CSS'tir: `.card`, `.card-body`, `.card-title`, `.card-img-top`. **Tooltip ve popover** ise performans nedeniyle **kendiliğinden başlamaz**; sayfada elle başlatılmaları gerekir (`new bootstrap.Tooltip(el)`; Bootstrap 4'te `$('[data-toggle="tooltip"]').tooltip()`).

**Formlar** (Bootstrap 5):

```html
<form class="needs-validation" novalidate>
  <div class="mb-3">
    <label for="email" class="form-label">E-posta</label>
    <input type="email" class="form-control" id="email" required>
    <div class="invalid-feedback">Geçerli bir e-posta girin.</div>
  </div>
  <div class="form-check form-switch mb-3">
    <input class="form-check-input" type="checkbox" role="switch" id="news">
    <label class="form-check-label" for="news">Bülten</label>
  </div>
  <button class="btn btn-primary" type="submit">Kaydol</button>
</form>
```

Açılır liste için `.form-select`, onay kutusu için `.form-check` kullanılır. Bootstrap doğrulamayı kendisi yapmaz; yalnızca görünümünü sağlar. `novalidate` tarayıcı balonlarını kapatır; gönderimde `form.checkValidity()` false ise gönderimi durdurup forma `.was-validated` eklersiniz ya da alanlara `.is-invalid` verirsiniz.

## Bootstrap 4 ile 5 arasındaki farklar

| Konu | Bootstrap 4 | Bootstrap 5 |
| --- | --- | --- |
| JavaScript | jQuery ve Popper.js 1 gerekir | Vanilla JS, Popper 2 (`@popperjs/core`); jQuery gerekmez |
| Data öznitelikleri | `data-toggle`, `data-target`, `data-dismiss` | `data-bs-toggle`, `data-bs-target`, `data-bs-dismiss` |
| Tarayıcılar | IE 10 ve 11 desteklenir | IE desteği bırakıldı |
| Yön adları | `ml-*`, `mr-*`, `pl-*`, `pr-*`, `float-left`, `text-right` | `ms-*`, `me-*`, `ps-*`, `pe-*`, `float-start`, `text-end` |
| Kırılma noktaları | xs–xl | xs–xxl (≥ 1400px eklendi) |
| Gutter | Sabit 30px, `.no-gutters` | `g-*`, `gx-*`, `gy-*`; `.g-0` |
| Formlar | `.form-group`, `.form-row`, `.form-inline`, `.custom-select`, `.custom-checkbox`, `.custom-switch`, `.custom-file` | Boşluk sınıfları (`mb-3`) ve ızgara, `.form-label`, `.form-select`, `.form-check`, `.form-switch`, dosya için `.form-control` |
| Input group | `.input-group-prepend` / `-append` sarmalayıcıları | Düğme ve metin doğrudan `.input-group` içine |
| Diğer adlar | `.sr-only`, `.close`, `.font-weight-bold`, `.badge-primary`, `.embed-responsive` | `.visually-hidden`, `.btn-close`, `.fw-bold`, `.bg-primary`, `.ratio` |
| Kaldırılanlar | `.jumbotron`, `.media`, `.card-deck`, `.btn-block` | Yardımcı sınıflar ve ızgarayla kurulur; tam genişlik düğmeler için `.d-grid` |
| Yardımcı sınıf üretimi | Sass döngüleri | **Utility API** (`$utilities` haritası) |

`left/right` yerine `start/end` adlandırmasının sebebi **RTL** desteğidir: Arapça ya da İbranice gibi sağdan sola yazılan dillerde "başlangıç" sağ taraftır. Mantıksal adlar sayesinde Bootstrap 5'in RTL derlemesi aynı HTML'le doğru çalışır.

Utility API ile kendi yardımcı sınıflarınızı Bootstrap'ın ürettiği biçimde, isterseniz responsive varyantlarıyla tanımlarsınız. Bu kod, `utilities` ile `utilities/api` içe aktarımlarının arasına yazılır:

```scss
$utilities: map-merge(
  $utilities,
  (
    "cursor": (
      property: cursor,
      class: cursor,
      responsive: true,
      values: auto pointer grab,
    )
  )
);
// Üretilen sınıflar: .cursor-pointer, .cursor-md-grab ...
```

## Sass ile özelleştirme

Bootstrap'ın Sass değişkenleri `!default` ile tanımlıdır: değişken zaten tanımlıysa Bootstrap onu ezmez. Bu yüzden kendi değerlerinizi Bootstrap'ın değişken dosyasını **içe aktarmadan önce** yazarsınız. Tamamını almak yerine yalnızca gereken parçaları içe aktarmak CSS'i küçültür.

```scss
// custom.scss
@import "bootstrap/scss/functions";        // 1. fonksiyonlar (renk hesapları için)

$primary: #6f42c1;                         // 2. değişken ezmeleri: import'tan ÖNCE
$border-radius: .5rem;
$enable-shadows: true;

@import "bootstrap/scss/variables";        // 3. zorunlu parçalar
@import "bootstrap/scss/variables-dark";
@import "bootstrap/scss/maps";
@import "bootstrap/scss/mixins";
@import "bootstrap/scss/root";

@import "bootstrap/scss/reboot";           // 4. yalnızca kullandığınız parçalar
@import "bootstrap/scss/type";
@import "bootstrap/scss/containers";
@import "bootstrap/scss/grid";
@import "bootstrap/scss/buttons";
@import "bootstrap/scss/forms";
@import "bootstrap/scss/utilities";

@import "bootstrap/scss/utilities/api";    // 5. yardımcı sınıfları en son üret
```

Haritaları değiştirmek (ör. `$theme-colors`'a yeni bir renk eklemek) ise `variables` içe aktarıldıktan **sonra**, `maps`'ten önce yapılır. Dosya adları sürüme göre değişir: `variables-dark` 5.3'te, `maps` 5.2'de eklendi; Bootstrap 4'te ikisi de yoktur. Bootstrap'ın Sass kaynakları `@import` kullandığı için güncel Dart Sass sürümleri kullanımdan kalkma uyarıları verebilir.

JavaScript tarafında da yalnızca gerekeni alın: `import Modal from 'bootstrap/js/dist/modal';` paketleyicinin kullanılmayan eklentileri dışarıda bırakmasını sağlar.

## CSS değişkenleri

Bootstrap 5 `:root` üzerinde `--bs-` önekli CSS değişkenleri tanımlar (`--bs-primary`, `--bs-body-font-family`). 5.2'den itibaren bileşenler de kendi değişkenlerini taşır; bu sayede yeni bir varyantı Sass derlemeden yazabilirsiniz:

```css
.btn-brand {
  --bs-btn-color: #fff;
  --bs-btn-bg: #6f42c1;
  --bs-btn-border-color: #6f42c1;
  --bs-btn-hover-bg: #59359a;
  --bs-btn-hover-border-color: #59359a;
}
```

Dikkat: `--bs-primary`'yi çalışma anında değiştirmek her şeyi yeniden renklendirmez; `.btn-primary` gibi pek çok bileşen değerini derleme anında Sass'tan alır. Kalıcı tema değişikliği için Sass değişkeni doğru yerdir. 5.3 ile gelen renk modları, `<html data-bs-theme="dark">` ile koyu temayı açar.

## Erişilebilirlik notları

- Bootstrap erişilebilirliği kendiliğinden sağlamaz: doğru HTML öğesi, etiket ve ARIA öznitelikleri sizin sorumluluğunuzdadır.
- Modal odağı içine taşır ve kapanınca açan öğeye geri verir; `aria-labelledby` ve `tabindex="-1"` unutulmamalıdır. Aynı anda birden fazla açık modal desteklenmez.
- Yalnızca simgeden oluşan düğmelere `aria-label` verin. Ekran okuyucuya özel metin için `.visually-hidden`, "içeriğe atla" bağlantısı için `.visually-hidden-focusable` kullanılır.
- Varsayılan paletteki bazı renk kombinasyonları WCAG kontrast oranını karşılamayabilir; renkleri özelleştirdiğinizde kontrastı ölçün. Bilgiyi yalnızca renkle vermeyin.
- Animasyonlar `prefers-reduced-motion` tercihine uyar. Devre dışı bir öğeye tooltip vermek için onu odaklanabilir bir sarmalayıcıya koyun.

## React ile Bootstrap

React projesinde Bootstrap'ın JavaScript'ini (ve jQuery'yi) yüklemek, DOM'u iki farklı sahibin değiştirmesi demektir. Doğru yol, yalnızca CSS'i alıp davranışı React'e bırakmaktır. **react-bootstrap**, bileşenleri React ile yeniden yazar ve yalnızca Bootstrap CSS'ine dayanır (2.x sürümü Bootstrap 5'i, 1.x sürümü Bootstrap 4'ü hedefler):

```jsx
import { useState } from 'react';
import 'bootstrap/dist/css/bootstrap.min.css';
import { Button, Modal } from 'react-bootstrap';

function ConfirmDelete({ onConfirm }) {
  const [show, setShow] = useState(false);

  return (
    <>
      <Button variant="danger" onClick={() => setShow(true)}>Sil</Button>
      <Modal show={show} onHide={() => setShow(false)}>
        <Modal.Header closeButton>
          <Modal.Title>Emin misiniz?</Modal.Title>
        </Modal.Header>
        <Modal.Body>Bu işlem geri alınamaz.</Modal.Body>
        <Modal.Footer>
          <Button variant="danger" onClick={onConfirm}>Sil</Button>
        </Modal.Footer>
      </Modal>
    </>
  );
}
```

Modalın açık olup olmadığı artık `data-bs-toggle` ile değil, React durumuyla (`show`) yönetilir.

## Bootstrap ile Tailwind

| | Bootstrap | Tailwind CSS |
| --- | --- | --- |
| Yaklaşım | Hazır bileşen sınıfları (`.btn`, `.card`) ve yardımcılar | Utility-first; bileşeni sınıflardan siz kurarsınız |
| Görünüm | Kutudan çıktığı gibi tutarlı; her site birbirine benzeyebilir | Tasarım tamamen size aittir |
| JavaScript | Etkileşimli bileşenlerle birlikte gelir | Yoktur; Headless UI, Radix gibi kütüphanelerle tamamlanır |
| Özelleştirme | Sass değişkenleri, CSS değişkenleri, Utility API | Tema yapılandırması |
| Boyut | Yalnızca gereken parçalar içe aktarılarak küçültülür | Yalnızca kullanılan sınıflar üretilir |
| Güçlü olduğu yer | Hızlı prototip, yönetim panelleri, tutarlı kurumsal arayüz | Özgün tasarım sistemleri, bileşen tabanlı çatılar |

Mülakatta "hangisi daha iyi" değil, "hangi durumda hangisi" sorulur: tasarımcısı olmayan bir iç araç için Bootstrap, kendine özgü bir ürün arayüzü için Tailwind mantıklıdır.

## 4'ten 5'e geçiş kontrol listesi

1. **Tarayıcı desteğini doğrulayın:** IE gerekiyorsa Bootstrap 5'e geçilemez.
2. **Paketleri güncelleyin:** `npm uninstall popper.js`, ardından `npm install bootstrap@5 @popperjs/core`; ya da Popper'ı içeren `bootstrap.bundle`'ı kullanın.
3. **Data özniteliklerini değiştirin:** `data-toggle`, `data-target`, `data-dismiss`, `data-parent` → `data-bs-*`.
4. **JavaScript çağrılarını değiştirin:** `$('#m').modal('show')` → `new bootstrap.Modal(el).show()`; olayları `addEventListener` ile dinleyin.
5. **Yön adlarını değiştirin:** `ml/mr/pl/pr` → `ms/me/ps/pe`; `float-*`, `text-*`, `border-*`, `rounded-*` ve `dropdown-menu-right` → `dropdown-menu-end`.
6. **Formları yeniden yazın:** `.form-group` → `mb-3`, `.form-row` → `row g-*`, `.custom-*` → `.form-select` / `.form-check` / `.form-switch`, etiketlere `.form-label`.
7. **Izgarayı denetleyin:** `.no-gutters` → `.g-0`; gutter genişliği değiştiği için hizalamalar kayabilir.
8. **Kaldırılan sınıfları bulun:** `.jumbotron`, `.media`, `.card-deck`, `.btn-block`, `.badge-pill` (→ `.rounded-pill`), `.sr-only`, `.close`.
9. **Sass'ı derleyin:** değişken ve fonksiyon adları değişti (ör. `theme-color-level()` kaldırıldı, yerine `tint-color()` / `shade-color()`); hataları ve uyarıları tek tek giderin.
10. **Görsel ve erişilebilirlik testi:** her kırılma noktasında ekran görüntüsü karşılaştırın; modal, dropdown ve navbar'ı klavyeyle deneyin.

## Mülakatta sorulur

- **"`col-12 col-md-6` ne demek?"** Mobile-first: 768px altında tam genişlik, 768px ve üstünde yarım genişlik. Daha büyük kırılma noktası sınıfı verilmedikçe md değeri yukarı doğru geçerlidir.
- **"Bootstrap 5'te neler değişti?"** jQuery bağımlılığı kalktı, `data-bs-*` önekine geçildi, IE bırakıldı, `start/end` mantıksal adları geldi, xxl ve `g-*` gutter'ları eklendi, formlar sadeleşti, Utility API geldi.
- **"`ml-*` neden `ms-*` oldu?"** RTL desteği için: fiziksel "sol" yerine mantıksal "başlangıç".
- **"Bootstrap'ı nasıl özelleştirirsin?"** `!important` ile ezmek yerine Sass değişkenlerini import'tan önce tanımlar, yalnızca gereken parçaları içe aktarırım; çalışma anı varyantları için CSS değişkenlerini kullanırım.
- **"React projesinde Bootstrap JS kullanır mısın?"** Hayır; CSS'i alır, davranışı react-bootstrap ya da kendi bileşenlerimle React durumuna bırakırım.
- **"Bootstrap mı Tailwind mi?"** Hazır bileşen ve hız gerekiyorsa Bootstrap, özgün tasarım ve tam kontrol gerekiyorsa Tailwind.

## Özet

- Izgara: container → row → col, 12 birim, mobile-first kırılma noktaları (xs–xl, Bootstrap 5'te xxl).
- Etkileşimli bileşenler JavaScript eklentisiyle çalışır; tooltip ve popover elle başlatılır.
- Bootstrap 5: jQuery yok, `data-bs-*`, IE yok, `start/end` adları, `g-*` gutter'lar, yeni form sınıfları, Utility API, Popper 2.
- Özelleştirme: Sass değişkenleri import'tan önce, yalnızca gereken parçalar; CSS değişkenleri çalışma anı için.
- React'te Bootstrap JS yerine react-bootstrap ya da yalnızca CSS.
- Geçişi kontrol listesiyle ve görsel testle yapın.
