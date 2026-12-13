---
title: Chrome DevTools ile Hata Ayıklama
summary: Elements, Console, Sources, Network, Performance, Lighthouse, Memory ve Application panelleri; kesme noktası türleri, CORS hatalarını okumak, Core Web Vitals, bellek sızıntısı bulmak, cihaz modu, Rendering paneli, React DevTools ve sistematik bir hata ayıklama akışı.
level: intermediate
---

Önyüz mülakatlarında "Bir hatayı nasıl ayıklarsın?" sorusunun iyi cevabı "her yere `console.log` koyarım" değildir. Beklenen, hangi araçla neye bakacağını bilmek ve bunu bir sırayla yapmaktır. Chrome DevTools (Edge'de de aynısı vardır) bunun için gereken her şeyi tarayıcının içinde sunar.

Açmak için `F12` ya da `Ctrl+Shift+I`; sayfadan bir öğe seçerek açmak için `Ctrl+Shift+C`. En kullanışlı kısayol **Command Menu**'dür: `Ctrl+Shift+P` ile her paneli ve ayarı adıyla bulursunuz ("Show Rendering", "Disable JavaScript", "Capture full size screenshot"). Bu dersteki kısayollar Windows/Linux içindir; macOS'ta `Ctrl` yerine `Cmd` kullanılır.

## Elements

DOM ağacını ve her öğeye uygulanan CSS'i gösterir. Yapılan değişiklikler yalnızca o anki sayfadadır; yenilemede kaybolur.

- **DOM düzenleme:** öznitelik ya da metne çift tıklayıp değiştirin, sağ tık > "Edit as HTML", öğeleri sürükleyip taşıyın, `H` ile gizleyin, `Delete` ile silin. `Ctrl+F` metin, CSS seçici ya da XPath ile arar.
- **Styles:** öğeye uyan bütün kurallar, özgüllük sırasıyla. Üstü çizili bildirim başka bir kural tarafından ezilmiştir; geçersiz değerler uyarı simgesiyle gösterilir. Onay kutusuyla bildirimi açıp kapatın, değerleri ok tuşlarıyla artırın. **`:hov`** öğeyi `:hover`, `:focus`, `:active` durumlarına zorlar; menüler ve tooltip'ler için vazgeçilmezdir. **`.cls`** sınıf ekleyip çıkarır.
- **Computed:** tarayıcının hesapladığı **nihai** değerler ve **kutu modeli** şeması (margin, border, padding, içerik). Bir değerin hangi kuraldan geldiğini görmek için yanındaki oka tıklayın. "Bu öğe neden 312 piksel?" sorusunun cevabı buradadır.
- **Flexbox ve Grid rozetleri:** DOM ağacında `flex` ve `grid` kapsayıcılarının yanında rozet çıkar; tıklayınca sayfada düzen çizgileri belirir. **Layout** sekmesi sayfadaki bütün grid'leri listeler, çizgi numaralarını ve alan adlarını gösterebilir. Styles'taki flexbox düzenleyici simgesi `justify-content` gibi değerleri görsel olarak denemeyi sağlar.
- **Changes** sekmesi DevTools'ta yaptığınız CSS değişikliklerini bir diff olarak listeler; deneyerek bulduğunuz çözümü koda taşımak kolaylaşır.
- Renk seçici metin rengi için **kontrast oranını** gösterir; **Accessibility** sekmesi öğenin erişilebilir adını ve ARIA özelliklerini.

## Console

Hataları ve günlükleri gösterir, ama aynı zamanda sayfanın bağlamında çalışan bir JavaScript ortamıdır.

```javascript
console.table(users, ['id', 'email']);        // dizi ya da nesne, seçilen sütunlarla tablo
console.group('checkout');                    // girintili, katlanabilir grup
console.log('items', items);
console.groupEnd();
console.time('filter');                       // süre ölçümü
const visible = rows.filter(matches);
console.timeEnd('filter');                    // filter: 12.4 ms
console.count('render');                      // kaçıncı kez çağrıldı
console.assert(total >= 0, 'negative total', total);   // yalnızca koşul yanlışsa yazar
console.trace('who called me?');              // çağrı yığınını yazar
```

```javascript
$0                          // Elements'te seçili öğe ($1–$4: öncekiler)
$('button.primary')         // document.querySelector (sayfa kendi $'ını tanımlamadıysa)
$$('li.item')               // querySelectorAll, ama gerçek dizi döndürür
getEventListeners($0)       // öğeye bağlı olay dinleyicileri
monitorEvents(window, 'resize')   // olayları konsola yazar
copy(JSON.stringify(state)) // sonucu panoya kopyalar
```

- **Canlı ifade** (Console araç çubuğundaki göz simgesi, "Create live expression"): bir ifadeyi sürekli yeniden değerlendirir. Odak sorunlarında `document.activeElement` klasik kullanımdır.
- **Preserve log** sayfa yenilense ya da yönlense de günlüğü korur; yönlendirme sırasında kaybolan hatalar için gereklidir.
- Seviye filtresi (Verbose, Info, Warnings, Errors) ve metin filtresi gürültüyü azaltır.

## Sources

JavaScript'i satır satır ayıklama yeri. `console.log`'a göre üstünlüğü: kodu değiştirmeden ve yeniden yüklemeden, o andaki **bütün** değişkenleri ve çağrı yığınını görmek.

| Kesme noktası | Nasıl | Ne zaman |
| --- | --- | --- |
| Satır | Satır numarasına tıklayın | Kodun nerede olduğunu biliyorsanız |
| Koşullu | Satır numarasına sağ tık > "Add conditional breakpoint" | Döngüde yalnızca `order.id === 42` iken durmak |
| Logpoint | Satır numarasına sağ tık > "Add logpoint" | Kodu değiştirmeden konsola yazdırmak; durmaz |
| DOM | Elements'te öğeye sağ tık > "Break on" > subtree modifications, attribute modifications, node removal | "Bu sınıfı kim ekliyor, bu öğeyi kim siliyor?" |
| XHR/fetch | Sources'ta "XHR/fetch Breakpoints", URL'nin bir parçası | "Bu isteği hangi kod atıyor?" |
| Olay dinleyici | "Event Listener Breakpoints", ör. Mouse > click | Tıklamayı hangi kodun işlediğini bilmiyorsanız |
| İstisna | "Pause on uncaught exceptions" / "Pause on caught exceptions" | Hatanın fırlatıldığı anı yakalamak |
| `debugger;` | Koda yazın | DevTools açıksa orada durur; commit'lemeyin |

Durunca:

- **Adımlar:** devam `F8`, üzerinden geç (step over) `F10`, içine gir (step into) `F11`, dışına çık (step out) `Shift+F11`.
- **Call Stack:** buraya hangi çağrılarla gelindi; bir çerçeveye tıklayınca o fonksiyonun değişkenlerini görürsünüz. **Scope:** yerel, closure ve global değişkenler; değerleri buradan değiştirebilirsiniz. **Watch:** sürekli izlemek istediğiniz ifadeler. Durmuşken Console da o kapsamda çalışır.
- Üçüncü taraf kodu (framework, `node_modules`) adım adım ilerlerken atlamak için dosyaya sağ tık > "Add script to ignore list".

**Source map ile orijinal kod:** derlenmiş kod okunmaz. Paketleyici source map üretiyorsa Sources, orijinal TypeScript ve JSX dosyalarını gösterir; kesme noktalarını doğrudan onlara koyarsınız. Source map yoksa küçültülmüş dosyayı alttaki `{}` düğmesiyle okunur biçime getirebilirsiniz. **Overrides** ile ağdan gelen bir dosyanın ya da yanıtın yerel kopyasını düzenleyip yenilemeden sonra da kullanılmasını sağlayabilirsiniz: üretimdeki bir hatayı denemenin hızlı yolu.

## Network

Her isteği, başlıklarını, gövdesini ve zamanlamasını gösterir.

- **Filtreleme:** tür düğmeleri (Fetch/XHR, Doc, CSS, JS, Img...) ve metin kutusu: `status-code:500`, `method:POST`, `domain:api.example.com`, `larger-than:100k`; başına `-` koymak tersine çevirir.
- **İstek ayrıntıları:** **Headers** (istek ve yanıt başlıkları, durum kodu), **Payload** (gönderilen gövde ve sorgu parametreleri), **Preview/Response**, **Initiator** (isteği hangi kod satırı başlattı), **Timing** (kuyrukta bekleme, DNS, bağlantı, TLS, sunucu yanıtını bekleme yani TTFB, içerik indirme), **Cookies**.
- **Size** sütunu `(memory cache)` ya da `(disk cache)` gösteriyorsa istek ağa hiç çıkmamıştır; `304` ise sunucuya sorulmuş ama içerik yeniden indirilmemiştir.
- **Disable cache:** DevTools açıkken HTTP önbelleğini kapatır. **Preserve log:** yönlendirme ve yenilemede listeyi korur.
- **Throttling:** yavaş ağ profilleri ve "Offline"; yükleme durumlarını, zaman aşımlarını ve yarış durumlarını görmenin yolu.
- **Sağ tık menüsü:** "Copy as cURL" ve "Copy as fetch" isteği terminalde ya da Console'da birebir tekrarlar; Fetch/XHR istekleri için "Replay XHR" isteği yeniden gönderir; "Block request URL" bir kaynağın yüklenememesini dener.
- **HAR:** bütün oturumu bir dosyaya dışa aktarır; başka birinin ağ sorununu kendi makinenizde incelemek için içe aktarılır. HAR çerezleri ve `Authorization` başlıklarını içerebilir; paylaşmadan önce temizleyin.

### CORS hatalarını okumak

```text
Access to fetch at 'https://api.example.com/orders' from origin 'http://localhost:5173'
has been blocked by CORS policy: Response to preflight request doesn't pass access
control check: No 'Access-Control-Allow-Origin' header is present on the requested resource.
```

1. Network'te istek **"CORS error"** durumuyla görünür. `Authorization` başlığı, `Content-Type: application/json` ya da `PUT`/`DELETE` gibi "basit olmayan" isteklerde önce bir **preflight** (`OPTIONS`) isteği gider ve listede ayrı satır olarak görünür.
2. Preflight yanıtının başlıklarına bakın: `Access-Control-Allow-Origin` doğru kökeni içeriyor mu, `-Allow-Methods` ve `-Allow-Headers` isteğinizdekileri kapsıyor mu, çerez gönderiyorsanız `-Allow-Credentials: true` var mı ve köken `*` değil mi?
3. CORS'u **tarayıcı uygular, sunucu düzeltir.** İstemcide `mode: 'no-cors'` çözüm değildir: okunamayan, opak bir yanıt verir. Geliştirmede bir proxy (bu projenin Vite yapılandırmasındaki `/api` gibi) isteği aynı kökenden göndererek sorunu ortadan kaldırır.
4. Sunucu 500 döndürüp CORS başlıklarını eklemeyi atladıysa tarayıcı bunu da CORS hatası olarak gösterir. Ayrıca preflight gerektirmeyen bir istek sunucuda **çalışmıştır**; tarayıcı yalnızca yanıtı JavaScript'e vermez. Sunucu günlüklerine de bakın.

## Performance

**Record** ile bir etkileşimi, **Record and reload** ile sayfa yüklemesini kaydedersiniz. Panel açıldığında sayfanın yerel LCP, CLS ve INP değerlerini canlı gösterir. Ayarlardaki **CPU throttling** (ör. 4 kat yavaşlatma) güçlü geliştirici makinesinde ortalama bir telefonu taklit eder.

- **Main** izi ana thread'in alev grafiğidir: üstte görev, altında çağırdıkları. 50 ms'yi aşan **uzun görevler** köşesinde kırmızı üçgen ve kırmızı taramayla işaretlenir; bunlar tıklamalara geç yanıtın (kötü INP) asıl nedenidir.
- Alttaki **Summary**, **Bottom-Up** ve **Call Tree** sekmeleri sürenin hangi fonksiyonlarda geçtiğini toplar.
- Mor **Layout** olaylarında "Forced reflow" uyarısı **layout thrashing** demektir: stil yazıp hemen ardından boyut okuyunca tarayıcı düzeni eşzamanlı olarak yeniden hesaplamak zorunda kalır.

```javascript
// Kötü: her turda yaz, sonra oku; her okuma düzeni yeniden hesaplatır
for (const box of boxes) {
  box.style.width = container.offsetWidth / 2 + 'px';
}

// İyi: önce bütün okumalar, sonra bütün yazmalar
const half = container.offsetWidth / 2;
for (const box of boxes) {
  box.style.width = half + 'px';
}
```

## Lighthouse ve Core Web Vitals

**Lighthouse** sayfayı denetleyip Performance, Accessibility, Best Practices ve SEO puanları ile somut öneriler verir. Ürettiği **laboratuvar verisidir**: tek makine, simüle edilmiş ağ ve CPU. Gerçek kullanıcıların deneyimi (**saha verisi**) Chrome UX Report, PageSpeed Insights ya da `web-vitals` kütüphanesiyle ölçülür. İkisi farklı sonuç verebilir; Google sıralamasında saha verisi esas alınır.

| Metrik | Ölçtüğü | İyi | Kötü |
| --- | --- | --- | --- |
| **LCP** (Largest Contentful Paint) | En büyük içerik öğesinin (genellikle ana görsel ya da başlık) çizilme süresi | ≤ 2,5 sn | > 4 sn |
| **INP** (Interaction to Next Paint) | Etkileşimden sonraki ilk boyamaya kadar geçen süre; sayfa ömrü boyunca en yavaşlardan biri | ≤ 200 ms | > 500 ms |
| **CLS** (Cumulative Layout Shift) | Beklenmedik düzen kaymalarının toplamı | ≤ 0,1 | > 0,25 |

Eşikler kullanıcıların %75'inde (75. yüzdelik) sağlanmalıdır. INP, Mart 2024'te FID'in yerini aldı. Lighthouse'un sayfa yükleme denetimi etkileşim içermediği için INP'yi ölçemez; onun yerine **TBT**'ye (Total Blocking Time) bakar. Tipik düzeltmeler: LCP için ana görseli `loading="lazy"` yapmamak ve `fetchpriority="high"` vermek; INP için uzun görevleri bölmek ve daha az JavaScript; CLS için görsellere `width`/`height` vermek ve geç yüklenen içeriğe yer ayırmak.

## Memory

Sayfa zamanla yavaşlıyor ve sekmenin belleği büyüyorsa sızıntı vardır. Önce Command Menu'den "Show Performance monitor" ile JS heap boyutunu ve DOM düğümü sayısını canlı izleyin. Sürekli artıyorsa:

1. **Memory** panelinde **Heap snapshot** alın.
2. Şüpheli işlemi birkaç kez tekrarlayın (modalı açıp kapatın, sayfalar arasında gidip gelin).
3. İkinci snapshot'ı alın, görünümü **Comparison**'a çevirin: hangi nesneler arttı?
4. Sınıf filtresine `Detached` yazın: DOM'dan çıkarılmış ama JavaScript'te hâlâ referansı tutulan **detached DOM** düğümleri listelenir.
5. Bir nesneyi seçip **Retainers** bölümünde onu kimin tuttuğunu izleyin: genellikle kaldırılmamış bir olay dinleyicisi, temizlenmemiş `setInterval`, global bir önbellek ya da temizleme fonksiyonu olmayan bir `useEffect`.

Memory panelindeki zaman çizelgesi üzerinde ayırma kaydı (allocations on timeline) belleğin zaman içinde nerede ayrıldığını gösterir; sızıntının hangi işlemle başladığını bulmaya yarar.

## Application

Tarayıcı tarafındaki depolamayı inceler ve değiştirir:

- **Local storage**, **Session storage**, **IndexedDB:** anahtar ve değerleri görün, düzenleyin, silin.
- **Cookies:** her çerezin `Domain`, `Path`, `Expires`, `HttpOnly`, `Secure` ve `SameSite` değerleri. `HttpOnly` çerezler JavaScript'ten (`document.cookie`) okunamaz ama burada görünür. "Oturum çerezi neden gönderilmiyor?" sorusunun cevabı çoğu zaman `SameSite` ya da `Secure`'dur.
- **Service workers:** kayıtlı çalışan ve durumu; "Update on reload", "Bypass for network", "Unregister". "Yeni sürümü yayınladım ama kullanıcı eskisini görüyor" sorununun klasik nedeni eski bir service worker'dır.
- **Cache storage:** Cache API ile saklanan yanıtlar. **Storage** bölümündeki "Clear site data" hepsini tek seferde temizler.

## Cihaz modu ve Rendering paneli

**Device toolbar** (`Ctrl+Shift+M`) sayfayı seçilen bir cihazın görüntü alanı, piksel yoğunluğu (DPR) ve dokunma olaylarıyla gösterir. "Responsive" modunda genişliği sürükleyerek kırılma noktalarını bulursunuz; araç çubuğu menüsündeki "Show media queries" tanımlı medya sorgularını çubuk olarak gösterir. Sınırı: motor hâlâ masaüstü Chrome'dur. Safari'ye özgü hatalar ve gerçek dokunmatik davranış için gerçek cihazda test gerekir.

**Rendering** paneli (Command Menu > "Show Rendering"):

- **Paint flashing:** yeniden boyanan alanları yeşil yanıp söndürür; gereksiz yere sürekli boyanan bir öğeyi hemen gösterir.
- **Layout Shift Regions:** kayan alanları vurgular; CLS'nin kaynağını bulmak için.
- **Emulate CSS media type** (`print`), `prefers-color-scheme` ve `prefers-reduced-motion` taklidi; koyu tema ve azaltılmış hareket desteğini denemek için. Renk körlüğü türlerini taklit etmek de buradadır.

## React DevTools

Tarayıcı eklentisi DevTools'a iki sekme ekler. **Components** bileşen ağacını, seçili bileşenin props, state ve hook değerlerini gösterir ve düzenletir; seçili bileşen Console'da `$r` ile erişilebilir. Ayarlardaki "Highlight updates when components render" gereksiz render'ları görünür kılar. **Profiler** bir etkileşimi kaydedip her commit'te hangi bileşenin ne kadar sürede render olduğunu alev grafiğiyle gösterir; "Record why each component rendered while profiling" ayarı açıkken nedenini de (props değişti, state değişti, üst bileşen render oldu) söyler.

## Sistematik hata ayıklama akışı

Hata: "Siparişi kaydet düğmesine basınca bazen hiçbir şey olmuyor."

1. **Yeniden üretin ve gözleyin.** Console açık, Preserve log işaretli. Kırmızı bir hata var mı? Yığın izinden source map ile orijinal satıra gidin.
2. **İstek gidiyor mu?** Network'te Fetch/XHR filtresi. İstek yoksa sorun istemcide; varsa durum koduna, Payload'a ve Response'a bakın.
3. **İstek yoksa:** Elements'te düğmeyi seçip **Event Listeners** sekmesinden ya da "Event Listener Breakpoints > Mouse > click" ile işleyiciyi bulun. Kesme noktası koyun, adım adım ilerleyin, Scope'ta değerleri okuyun. "Bazen" diyorsa koşullu kesme noktası ya da logpoint kullanın.
4. **İstek 4xx/5xx dönüyorsa:** "Copy as cURL" ile tekrarlayın, gönderilen veriyi ve başlıkları kontrol edin, aynı zaman damgasıyla sunucu günlüklerine bakın.
5. **"Bazen" için koşulları değiştirin:** Network throttling ve CPU yavaşlatma yarış durumlarını ortaya çıkarır (ör. kullanıcı yükleme bitmeden ikinci kez tıklıyor).
6. **Hipotezi doğrulayın, düzeltin, kanıtlayın.** Hatayı yeniden üreten bir test yazın; düzeltme sonrası aynı adımlarla tekrar deneyin.

Ana fikir: tahmin ederek kod değiştirmek yerine, **gözlemle sorunun yerini daraltmak**: istemci mi sunucu mu, hangi olay, hangi satır, hangi değer.

## Mülakatta sorulur

- **"Bir öğeye uygulanan stil neden çalışmıyor?"** Elements > Styles'ta kural var mı, üstü çizili mi (özgüllük ya da sıra), geçersiz mi; Computed'da nihai değer ne ve nereden geliyor.
- **"Bir değişkenin değerini koda dokunmadan nasıl görürsün?"** Logpoint ya da kesme noktası ve Scope/Watch.
- **"CORS hatası alıyorsun. Ne yaparsın?"** Network'te preflight'ı ve yanıt başlıklarını incelerim; düzeltme sunucuda yapılır, geliştirmede proxy kullanılır.
- **"Sayfa zamanla yavaşlıyor."** Performance monitor ile bellek ve DOM düğümlerini izlerim, heap snapshot'ları karşılaştırırım, detached düğümleri ve retainer'ları incelerim.
- **"Core Web Vitals nelerdir?"** LCP (yükleme, ≤ 2,5 sn), INP (etkileşim, ≤ 200 ms), CLS (görsel kararlılık, ≤ 0,1); 75. yüzdelikte, saha verisiyle.
- **"Bir tıklama geç tepki veriyor."** Performance kaydında uzun görevleri ve forced reflow uyarılarını ararım; işi bölerim ya da ana thread'den taşırım.

## Özet

- Elements: DOM ve CSS'i canlı düzenleyin, Computed ve kutu modeliyle nihai değeri görün, `:hov` ile durumları zorlayın.
- Console bir JavaScript ortamıdır: `console.table`, `time`, `$0`, canlı ifadeler.
- Sources: satır, koşullu, logpoint, DOM, fetch ve olay kesme noktaları; Call Stack, Scope, Watch; source map ile orijinal kod.
- Network: filtreleyin, ayrıntıyı okuyun, yavaşlatın, cURL olarak kopyalayın; CORS'u tarayıcı uygular, sunucu düzeltir.
- Performance ve Lighthouse uzun görevleri ve LCP, INP, CLS'yi; Memory sızıntıları; Application depolamayı gösterir.
- Tahminle değil, gözlemle daraltın: istemci mi sunucu mu, hangi olay, hangi satır, hangi değer.
