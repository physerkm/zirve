---
title: jQuery ve Modern Karşılıkları
summary: jQuery'nin neden doğduğu ve bugün nerede karşınıza çıktığı. Seçiciler, DOM düzenleme, olay delegasyonu, AJAX ve Deferred, eklenti deseni, performans, XSS, vanilla JS karşılıkları ve jQuery'den kademeli çıkış.
minutes: 20
level: intermediate
---

Yeni bir projeye bugün jQuery ile başlayan pek olmaz, ama kurumsal ilanlarda hâlâ sık geçer. Sebebi basittir: on yıllardır yaşayan yönetim panelleri, WordPress temaları, ASP.NET MVC sayfaları ve Bootstrap 4 tabanlı arayüzler jQuery ile yazıldı. Mülakatta beklenen, jQuery kodunu rahatça okuyup bakımını yapabilmek, tuzaklarını bilmek ve gerektiğinde onu güvenle söküp atabilmektir.

## Neden ortaya çıktı, neden hâlâ karşınıza çıkar?

jQuery 2006'da çıktığında tarayıcılar aynı işi farklı API'lerle yapıyordu: eski Internet Explorer olay dinlemek için `addEventListener` yerine `attachEvent`, AJAX için `ActiveXObject` kullanıyordu; `querySelectorAll` henüz yoktu. jQuery bütün bunları tek ve kısa bir API'nin arkasına sakladı: "bir kez yaz, her tarayıcıda çalışsın".

Bugün tarayıcılar standartlaştı: `querySelector`, `classList`, `closest`, `fetch` ve `addEventListener` her yerde var. Yine de jQuery'yi şuralarda görürsünüz:

- Yıllardır geliştirilen kurumsal uygulamalar ve yönetim panelleri.
- WordPress ve benzeri CMS temaları, eklentileri.
- Bootstrap 4'ün JavaScript bileşenleri (modal, dropdown, collapse) ve DataTables, Select2 gibi jQuery eklentileri.

## `$()` ve seçiciler

`$` (ya da `jQuery`) tek bir fonksiyondur ve aldığı argümana göre farklı iş yapar:

```javascript
const $cart = $('#cart');                    // CSS seçicisi: id
const $items = $('.cart-item');              // sınıf: eşleşen BÜTÜN öğeler
const $emails = $('form input[type=email]'); // her CSS seçicisi çalışır
const $self = $(document.body);              // DOM öğesini sarmalar
const $row = $('<li>', { text: 'Yeni' });    // yeni öğe oluşturur
$(() => init());                             // fonksiyon: DOM hazır olunca çalıştırır
```

Bilinmesi gerekenler:

- Sonuç her zaman bir **jQuery nesnesidir**: eşleşen öğelerin dizi benzeri bir sarmalayıcısı. Hiç eşleşme yoksa bile hata vermez; işlemler sessizce hiçbir şey yapmaz. Varlığı `.length` ile denetleyin. Vanilla `querySelector` ise `null` döndürür ve sonraki erişim `TypeError` fırlatır.
- Asıl DOM öğesine `$cart[0]` ya da `$cart.get(0)` ile ulaşılır.
- jQuery nesnesi tutan değişkenlere `$` öneki vermek yaygın bir konvansiyondur.
- `:visible`, `:eq()`, `:first` gibi jQuery'ye özgü seçiciler standart CSS değildir; tarayıcının yerel seçici motorundan yararlanamaz ve konuma dayalı olanlar jQuery 3.4'te kullanımdan kaldırıldı. Yerine `.filter()`, `.eq()`, `.first()` metotları kullanılır.

## DOM hazır olunca

```javascript
$(document).ready(function () { /* ... */ });
$(function () { /* ... */ });                 // aynı şeyin kısa yazımı

document.addEventListener('DOMContentLoaded', () => { /* ... */ });   // vanilla
```

Üçü de HTML ayrıştırılıp DOM kurulduğunda çalışır; resimlerin yüklenmesini beklemez (onu `load` olayı bekler). jQuery 3'te `ready` geri çağrıları, DOM zaten hazır olsa bile her zaman eşzamansız çalışır. Betiği `<script defer>` ya da `type="module"` ile yüklerseniz kod zaten DOM ayrıştırıldıktan sonra çalışır ve bu sarmalayıcıya gerek kalmaz.

## DOM gezinme ve düzenleme

```javascript
const $card = $(event.target).closest('.card');   // yukarı doğru en yakın eşleşme
$card.find('.price').text('120 TL');              // aşağı doğru arama
$card.siblings().removeClass('active');           // kardeşler
$card.addClass('active').attr('aria-current', 'true');

$('#terms').prop('checked');                       // true / false
$('#terms').attr('checked');                       // HTML'deki ilk değer ya da undefined
$('#qty').val(3);                                  // form değeri
$('#list').append($('<li>').text('Süt'));          // sona ekle
$('.toast').remove();                              // DOM'dan ve olaylarıyla birlikte sil
```

İki klasik soru:

- **`.attr` ile `.prop` farkı:** `attr` HTML özniteliğini (sayfa yüklendiğindeki ilk değer), `prop` DOM özelliğini (güncel durum) okur. `checked`, `selected`, `disabled` için her zaman `.prop` kullanın.
- **`.data()`:** `data-*` özniteliklerini ilk okumada belleğe alır ve tip dönüştürür (`"42"` → `42`). `.data('id', 5)` ile yazmak özniteliği **değiştirmez**; DOM'da `data-id` eski değeriyle kalır.

## Olaylar ve olay delegasyonu

```javascript
// Doğrudan bağlama: yalnızca ŞU AN var olan .delete düğmelerine
$('.delete').on('click', function () { $(this).closest('li').remove(); });

// Delegasyon: dinleyici kalıcı üst öğede, sonradan eklenen düğmeler de çalışır
$('#todo-list').on('click', '.delete', function (event) {
  event.preventDefault();
  $(this).closest('li').remove();      // this: tıklanan .delete öğesi
});

// Vanilla karşılığı
document.querySelector('#todo-list').addEventListener('click', (event) => {
  const button = event.target.closest('.delete');
  if (!button) return;
  button.closest('li').remove();
});
```

Delegasyon olayın **kabarcıklanmasına** (bubbling) dayanır: tıklama hedeften yukarı doğru yayılır ve üst öğedeki tek dinleyici, hedefin seçiciyle eşleşip eşleşmediğine bakar. Faydaları: dinamik eklenen öğeler de çalışır, bin satırlık bir tabloda bin yerine tek dinleyici olur.

- jQuery işleyicisinde `return false` hem `preventDefault()` hem `stopPropagation()` yapar; vanilla `addEventListener`'da ise hiçbir etkisi yoktur.
- `.on('click.cart', fn)` gibi **ad alanlı** olaylar, `.off('.cart')` ile yalnızca kendi dinleyicilerinizi kaldırmanızı sağlar.
- `.live()` 1.9'da kaldırıldı; `.bind()` ve `.delegate()` 3.0'da kullanımdan kalktı. Hepsinin yerine `.on()` kullanılır.

## AJAX, jqXHR ve Deferred

```javascript
$.ajax({
  url: '/api/orders',
  method: 'POST',
  contentType: 'application/json',            // varsayılan form-urlencoded'dır
  data: JSON.stringify({ sku: 'A-1', quantity: 2 }),
  dataType: 'json',                           // yanıtı JSON olarak ayrıştır
})
  .done((order) => console.log(order.id))
  .fail((jqXHR, textStatus) => console.error(jqXHR.status, textStatus))
  .always(() => hideSpinner());

$.get('/api/orders', { page: 2 });             // kısa yazım, sorgu dizgisine çevrilir
const orders = await $.getJSON('/api/orders'); // jqXHR "thenable" olduğu için await edilebilir
```

`$.ajax` bir **jqXHR** döndürür. jqXHR, jQuery'nin **Deferred** nesnesine dayanır ve Promise arayüzünü uygular: `.done/.fail/.always` jQuery'ye özgüdür, `.then/.catch` ise standart Promise gibi davranır. jQuery 3'ten itibaren Deferred, Promises/A+ ile uyumludur: `then` geri çağrıları eşzamansız çalışır ve içinde fırlatılan hata reddedilmeye dönüşür. Eski jqXHR metotları `.success/.error/.complete` 3.0'da kaldırıldı.

`fetch`'e geçerken en çok atlanan fark: jQuery 404 ya da 500 yanıtında `fail`'e düşer, `fetch` ise yalnızca ağ hatasında reddedilir.

```javascript
const response = await fetch('/api/orders', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ sku: 'A-1', quantity: 2 }),
});
if (!response.ok) throw new Error(`HTTP ${response.status}`);   // 4xx/5xx'i elle denetle
const order = await response.json();
```

Bir fark daha: jQuery aynı kökenli isteklere `X-Requested-With: XMLHttpRequest` başlığını ekler. Sunucu tarafında bu başlığa bakan eski kod (ör. ASP.NET MVC'deki `Request.IsAjaxRequest()`), `fetch`'e geçince başlık elle eklenmezse farklı davranır.

## Zincirleme ve eklenti yazma

Neredeyse her jQuery metodu aynı jQuery nesnesini döndürür; bu yüzden işlemler art arda yazılabilir. Eklentiler de bu kurala uyar: `$.fn`, bütün jQuery nesnelerinin prototipidir ve buraya eklenen metot her seçimde kullanılabilir.

```javascript
(function ($) {
  $.fn.highlight = function (options) {
    const settings = $.extend({ color: '#fff3cd', duration: 1500 }, options);

    return this.each(function () {           // zincirleme bozulmasın diye this döndürülür
      const $el = $(this);
      $el.css('background-color', settings.color);
      setTimeout(() => $el.css('background-color', ''), settings.duration);
    });
  };
})(jQuery);

$('.row.updated').highlight({ duration: 800 }).addClass('seen');
```

Desenin parçaları: `$`'ın başka kütüphanelerle çakışmaması için IIFE, varsayılanları `$.extend` ile birleştirme, her öğe için `this.each` ve sonunda `this` döndürme. İyi bir eklenti olaylarını ad alanıyla bağlar ve bir `destroy` yolu sunar.

## Performans

```javascript
// Yavaş: her turda seçiciyi yeniden çalıştırır ve DOM'a tek tek yazar
items.forEach((item) => {
  $('#list').append(`<li>${item.name}</li>`);   // üstelik XSS açığı
});

// Hızlı: seçiciyi önbelleğe al, öğeleri bellekte kur, DOM'a bir kez yaz
const $list = $('#list');
const rows = items.map((item) => $('<li>').text(item.name));
$list.empty().append(rows);
```

- Seçim sonucunu bir değişkende tutun; aynı seçiciyi döngüde tekrar çalıştırmayın.
- Aramayı daraltın: `$list.find('li')`, belgenin tamamını taramaktan hızlıdır.
- DOM'a toplu yazın. Ağır işlemlerde öğeyi `.detach()` ile ayırıp işleyin, sonra geri ekleyin.
- Okuma ve yazmayı karıştırmayın: döngüde `.height()` okuyup ardından stil yazmak tarayıcıyı her turda yerleşimi yeniden hesaplamaya zorlar (layout thrashing).
- Çok sayıda öğe için tek tek dinleyici yerine delegasyon; `.animate()` yerine CSS geçişleri.

## Güvenlik: `.html()` ve XSS

```javascript
const name = new URLSearchParams(location.search).get('name');

$('#greeting').html(`Merhaba ${name}`);    // TEHLİKELİ: name = <img src=x onerror=alert(1)>
$('#greeting').text(`Merhaba ${name}`);    // güvenli: metin olarak eklenir

$('<a>', { href: safeUrl, text: label });  // öznitelikleri ve metni ayrı verin
```

- `.html()`, `.append()`, `.prepend()`, `.before()`, `.after()` dizgi alırsa onu **HTML olarak ayrıştırır**. Kullanıcı verisi için `.text()` ya da yukarıdaki nesne biçimini kullanın.
- `$(kullaniciVerisi)` da tehlikelidir: dizgi `<` ile başlıyorsa seçici değil HTML olarak yorumlanır.
- `href` gibi özniteliklere giren URL'lerde `javascript:` şemasını engelleyin.
- jQuery'yi güncel tutun: 3.4.0 `$.extend(true, ...)` ile prototip kirletme açığını, 3.5.0 HTML işleme kaynaklı XSS açıklarını kapattı. Eski sürümler güvenlik taramalarında ilk işaretlenen bağımlılıklardandır.

## Vanilla JS karşılıkları

| İş | jQuery | Vanilla JS |
| --- | --- | --- |
| Tek öğe seçme | `$('#cart')` | `document.querySelector('#cart')` |
| Çok öğe seçme | `$('.item')` | `document.querySelectorAll('.item')` |
| Sınıf | `.addClass('a')`, `.toggleClass('a')` | `el.classList.add('a')`, `el.classList.toggle('a')` |
| Öznitelik | `.attr('href')` | `el.getAttribute('href')` |
| Metin / HTML | `.text(v)`, `.html(v)` | `el.textContent = v`, `el.innerHTML = v` |
| Stil | `.css('color', 'red')` | `el.style.color = 'red'` |
| Ekleme / silme | `.append(child)`, `.remove()` | `el.append(child)`, `el.remove()` |
| En yakın üst | `.closest('.card')` | `el.closest('.card')` |
| Veri | `.data('id')` | `el.dataset.id` |
| Gizleme | `.hide()` | `el.hidden = true` |
| Olay | `.on('click', fn)` | `el.addEventListener('click', fn)` |
| AJAX | `$.getJSON(url)` | `fetch(url).then((r) => r.json())` |
| DOM hazır | `$(fn)` | `DOMContentLoaded` ya da `<script defer>` |

En önemli kavramsal fark **örtük yinelemedir**: jQuery metotları seçimdeki bütün öğelere uygulanır, vanilla API'ler ise tek öğe üzerinde çalışır.

```javascript
$('.item').addClass('active');
document.querySelectorAll('.item').forEach((el) => el.classList.add('active'));
```

## jQuery'den çıkış stratejisi

"Hepsini baştan yazalım" yerine kademeli ilerleyin:

1. **Envanter çıkarın:** jQuery hangi sayfalarda, hangi eklentilerle (DataTables, Select2, Bootstrap 4 JS) kullanılıyor?
2. **Yeni kullanımı durdurun:** yeni kodu vanilla JS ya da kullandığınız çatıyla yazın; `eslint-plugin-no-jquery` gibi bir lint kuralıyla yeni jQuery çağrılarını engelleyin.
3. **Önce güncelleyin:** jQuery Migrate eklentisi kullanımdan kalkmış API'leri konsolda uyarı olarak gösterir. Güncel 3.x sürümüne çıkmak güvenlik açıklarını kapatır.
4. **Modül modül değiştirin:** seçiciler, sınıflar ve olaylar kolaydır; `$.ajax` → `fetch` geçişinde HTTP hata farkına ve başlıklara dikkat edin.
5. **Eklentileri değiştirin:** jQuery'siz alternatiflere geçin; Bootstrap 4 → 5 geçişi jQuery bağımlılığını kendiliğinden kaldırır.
6. **Kaldırın ve ölçün:** son kullanım gidince betik etiketini ve paketi silin, paket boyutundaki düşüşü ölçün.

## React ile birlikte kullanmak

Aynı DOM ağacının iki sahibi olamaz. React, DOM'u kendi sanal DOM'una göre günceller ve jQuery'nin yaptığı değişikliklerden haberi yoktur. Sonuçlar: jQuery'nin eklediği öğeler bir sonraki render'da silinir ya da React kendi bilmediği bir düğümü kaldırmaya çalışıp hata verir; durum iki yerde tutulur ve senkron kalmaz; bileşen ayrılınca jQuery dinleyicileri sızıntı yapar.

Kaçınılmazsa (ör. değiştirilemeyen bir jQuery eklentisi) eklentiyi bir bileşene hapsedin: React o öğenin içine hiçbir şey render etmesin, eklenti `useEffect` içinde kurulsun ve temizleme fonksiyonunda yok edilsin.

```jsx
function LegacyDatePicker({ onSelect }) {
  const inputRef = useRef(null);
  const onSelectRef = useRef(onSelect);

  useEffect(() => {
    onSelectRef.current = onSelect;           // en güncel geri çağrıyı tut
  });

  useEffect(() => {
    const $input = $(inputRef.current);
    $input.datepicker({ onSelect: (date) => onSelectRef.current(date) });
    return () => $input.datepicker('destroy');   // bileşen ayrılınca eklentiyi yok et
  }, []);

  return <input ref={inputRef} type="text" />;
}
```

Bu bir geçiş köprüsüdür, kalıcı mimari değildir.

## Mülakatta sorulur

- **"Sonradan eklenen öğelerde tıklama neden çalışmıyor?"** Dinleyici bağlandığında öğe yoktu. Kalıcı bir üst öğeye delegasyonla bağlarım: `.on('click', '.child', fn)`.
- **"`.attr('checked')` ile `.prop('checked')` farkı?"** Biri ilk HTML değerini, diğeri güncel durumu verir. Durum için `.prop`.
- **"`.html()` ile `.text()` hangisi, neden?"** Kullanıcı verisi için `.text()`; `.html()` girdiyi HTML olarak ayrıştırır ve XSS'e açar.
- **"jqXHR ile Promise ilişkisi?"** jqXHR, Deferred üzerine kuruludur ve Promise arayüzünü uygular; `then` ile zincirlenir, `await` edilebilir. jQuery 3'ten beri Promises/A+ uyumludur.
- **"`$.ajax`'ı `fetch` ile değiştirirken neye dikkat edersin?"** `fetch` 4xx/5xx'te reddedilmez, `response.ok` denetlenmeli; JSON gövdesi ve `Content-Type` elle verilmeli; `X-Requested-With` başlığı eklenmez.
- **"jQuery'yi bugün kullanır mısın?"** Yeni projede gerek yok; tarayıcı API'leri yeterli. Mevcut projede bakımını yapar, güncel tutar ve kademeli olarak çıkarırım.

## Özet

- jQuery tarayıcı farklarını gizlemek için doğdu; bugün eski kod tabanlarında ve jQuery eklentilerinde yaşıyor.
- `$()` her zaman jQuery nesnesi döndürür; eşleşme yoksa sessizce hiçbir şey yapmaz.
- Dinamik öğeler için olay delegasyonu: `.on('click', '.child', fn)`.
- jqXHR Promise arayüzünü uygular; `fetch` HTTP hatalarında reddedilmez.
- Kullanıcı verisi için `.text()`; seçicileri önbelleğe alın, DOM'a toplu yazın.
- Çıkış kademeli olmalı; React ile birlikte zorunluysa jQuery'yi tek bir bileşene hapsedin.
