---
title: REST İstekleri ve fetch
summary: REST'in temelleri, fetch'in tuzakları, iptal ve zaman aşımı, hata türleri, yeniden deneme, eşzamanlı istekler ve yarış durumları, tekrar kullanılabilir bir API istemcisi, kimlik doğrulama, CORS, önbellekleme ve sayfalama.
minutes: 22
level: intermediate
---

Ön yüz geliştiricisinin günlük işi büyük ölçüde bir REST API'yle konuşmaktır. Mülakatta `fetch` çağrısını yazabilmek yetmez; beklenen, hata, iptal, yeniden deneme ve yarış durumlarını düşünen bir istemci katmanı tasarlayabilmektir. Promise ve `async`/`await` temelleri için [Event Loop, Promise ve async/await](/tracks/javascript/event-loop-ve-promise) dersine bakın.

## REST temelleri

REST'te her şey bir **kaynaktır** ve bir URL ile adlandırılır: `/users`, `/users/42`, `/users/42/orders`. URL'ler isimdir; ne yapılacağını **HTTP metodu** söyler.

| Metot | Amaç | Güvenli | İdempotent |
| --- | --- | --- | --- |
| `GET` | Kaynağı oku | Evet | Evet |
| `POST` | Yeni kaynak oluştur ya da işlem başlat | Hayır | **Hayır** |
| `PUT` | Kaynağı bütünüyle değiştir | Hayır | Evet |
| `PATCH` | Kaynağın bir kısmını güncelle | Hayır | Garanti değil |
| `DELETE` | Kaynağı sil | Hayır | Evet |

**Güvenli**, sunucudaki durumu değiştirmez demektir. **İdempotent**, aynı isteği bir ya da on kez göndermenin sunucuda aynı sonucu bırakması demektir: `PUT /users/42 { name: 'Ada' }` kaç kez gönderilirse gönderilsin sonuç aynıdır; `POST /orders` her seferinde yeni bir sipariş oluşturur. Bu ayrım, hangi isteğin otomatik olarak yeniden denenebileceğini belirler.

Durum kodları:

- **2xx başarı:** `200 OK`, `201 Created` (yeni kaynağın adresi `Location` başlığında), `204 No Content` (gövde yok).
- **3xx yönlendirme ve önbellek:** `301`/`308` kalıcı taşınma, `304 Not Modified`.
- **4xx istemci hatası:** `400` geçersiz istek, `401` kimlik doğrulanmamış ("kimsin?"), `403` yasak ("kim olduğunu biliyorum ama iznin yok"), `404`, `409` çakışma, `422` doğrulama hatası, `429` çok fazla istek.
- **5xx sunucu hatası:** `500`, `502`/`504` ağ geçidi sorunları, `503` hizmet geçici olarak yok.

Sık kullanılan başlıklar: `Content-Type` (gönderdiğim gövdenin biçimi), `Accept` (istediğim yanıt biçimi), `Authorization`, `Cache-Control`, `ETag`, `Retry-After`.

## fetch ayrıntıları

**En sık yapılan hata:** `fetch` yalnızca ağ hatasında ya da iptal edildiğinde reddeder. `404` ya da `500` yanıtı da bir yanıttır; Promise başarıyla tamamlanır. Durumu `response.ok` (200–299 arası) ile siz denetlemelisiniz.

```javascript
const response = await fetch('/api/users/42');
if (!response.ok) {
  throw new Error(`HTTP ${response.status}`);   // bu satır olmadan 404 sessizce geçer
}
const user = await response.json();             // gövde de bir Promise ile, bir kez okunur
```

JSON gövde göndermek için gövdeyi kendiniz dizgiye çevirir ve başlığı eklersiniz: `fetch('/api/orders', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(order) })`. `fetch` nesneyi kendisi çevirmez; `body: order` yazarsanız sunucuya `"[object Object]"` gider. `FormData` gönderirken `Content-Type` başlığını **eklemeyin**; tarayıcı onu `boundary` değeriyle birlikte kendisi yazar.

Sorgu parametrelerini elle birleştirmek yerine `URLSearchParams` kullanın; kodlamayı doğru yapar:

```javascript
const params = new URLSearchParams({ q: 'çay & kahve', page: 2 });
params.append('tag', 'sıcak');
params.append('tag', 'yeni');                  // aynı anahtar birden fazla kez olabilir
const url = new URL('/api/products', 'https://example.com');
url.search = params.toString();
console.log(url.href);
// https://example.com/api/products?q=%C3%A7ay+%26+kahve&page=2&tag=s%C4%B1cak&tag=yeni
```

## İptal ve zaman aşımı

`fetch`'in kendi zaman aşımı yoktur; yanıt gelmezse istek çok uzun süre bekleyebilir. İptal `AbortController` ile, zaman aşımı `AbortSignal.timeout` ile yapılır; ikisini `AbortSignal.any` birleştirir:

```javascript
const controller = new AbortController();
cancelButton.onclick = () => controller.abort();

try {
  const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(5000)]);
  const response = await fetch('/api/report', { signal });
  // ...
} catch (error) {
  if (error.name === 'TimeoutError') showMessage('Sunucu yanıt vermedi.');
  else if (error.name === 'AbortError') { /* kullanıcı iptal etti: hata değil */ }
  else throw error;
}
```

İptal, isteğin sunucuya ulaşmadığı anlamına gelmez: bir `POST` işlenmiş olabilir, yalnızca yanıtını beklemekten vazgeçmişsinizdir.

## Hata türlerini ayırmak

| Tür | Nasıl görünür | Ne yapılır |
| --- | --- | --- |
| Ağ hatası | `fetch` `TypeError` ile reddeder ("Failed to fetch"). CORS hataları da böyle görünür. | Bağlantı mesajı, yeniden deneme |
| İptal / zaman aşımı | `AbortError` / `TimeoutError` | İptal sessizce yutulur; zaman aşımı bildirilir |
| HTTP hatası | `response.ok === false`; gövdede çoğu zaman ayrıntı (`application/problem+json`) | Duruma göre: 401 oturum, 422 form hataları, 5xx yeniden deneme |
| Ayrıştırma hatası | `response.json()` `SyntaxError` fırlatır (HTML hata sayfası, boş `204` gövdesi) | Hata kaydı; içerik türünü denetlemek |

## Yeniden deneme ve üstel geri çekilme

Yalnızca **geçici** hataları (ağ hatası, `408`, `429`, `500`, `502`, `503`, `504`) ve yalnızca **idempotent** istekleri yeniden deneyin. `400` ya da `404` tekrar denemekle düzelmez; bir `POST`'u körü körüne tekrarlamak çift sipariş ya da çift ödeme demektir. `POST` yeniden denenecekse sunucu bir `Idempotency-Key` başlığını desteklemelidir. Bekleme süresi her denemede katlanır (**üstel geri çekilme**) ve binlerce istemcinin aynı anda geri dönmemesi için rastgele bir pay (**jitter**) eklenir.

```javascript
const RETRYABLE = new Set([408, 429, 500, 502, 503, 504]);
const IDEMPOTENT = new Set(['GET', 'HEAD', 'PUT', 'DELETE']);
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function fetchWithRetry(url, options = {}, { retries = 3, baseDelay = 500 } = {}) {
  const method = (options.method ?? 'GET').toUpperCase();
  const maxRetries = IDEMPOTENT.has(method) ? retries : 0;   // POST tekrarlanmaz

  for (let attempt = 0; ; attempt++) {
    try {
      const response = await fetch(url, options);
      if (!RETRYABLE.has(response.status) || attempt >= maxRetries) return response;
    } catch (error) {
      if (options.signal?.aborted || attempt >= maxRetries) throw error;   // iptal edildiyse dur
    }
    await wait(baseDelay * 2 ** attempt + Math.random() * baseDelay);    // ~500, 1000, 2000 ms
  }
}
```

Sunucu `429` ya da `503` ile birlikte `Retry-After` başlığı gönderiyorsa kendi hesabınız yerine ona uyun.

## Eşzamanlı istekler

Bağımsız istekleri `Promise.all` ile birlikte başlatın; bazıları başarısız olabiliyorsa `Promise.allSettled` kullanın. Ama 500 isteği aynı anda başlatmak sunucuyu ve tarayıcıyı zorlar (HTTP/1.1'de tarayıcı bir sunucuya aynı anda yaklaşık 6 bağlantı açar). Çözüm, **sınırlı eşzamanlılıktır**:

```javascript
async function mapWithLimit(items, limit, task) {
  const results = new Array(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const index = next++;                 // tek thread: iki işçi aynı indeksi alamaz
      results[index] = await task(items[index], index);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;                           // girdi sırasıyla
}
// mapWithLimit(userIds, 5, (id) => api.get(`/users/${id}`)): en fazla 5 istek aynı anda
```

## Yarış durumları

Kullanıcı arama kutusuna önce "ja", sonra "java" yazar. İki istek yola çıkar; "ja" yanıtı daha geç gelirse **eski yanıt yenisini ezer**:

```javascript
const fakeFetch = (term, ms) => new Promise((resolve) => setTimeout(() => resolve(term), ms));

let shown = '';
async function search(term, ms) {
  shown = await fakeFetch(term, ms);
  console.log('ekranda:', shown);
}

search('ja', 200);     // yavaş yanıt
search('java', 50);    // hızlı yanıt
// ekranda: java
// ekranda: ja      ← kullanıcı "java" yazdı ama ekranda "ja" sonuçları kaldı
```

İki çözüm: yalnızca **son** isteğin yanıtını kabul etmek (bir sayaçla) ya da yeni istek başlarken öncekini **iptal etmek**. İptal, gereksiz ağ trafiğini de keser:

```javascript
let controller;
async function search(term) {
  controller?.abort();                       // önceki istek artık önemsiz
  controller = new AbortController();
  const response = await fetch(`/api/search?q=${encodeURIComponent(term)}`, { signal: controller.signal });
  render(await response.json());            // iptal edilen çağrı AbortError ile reddeder: çağıran yutmalı
}
```

React'te `useEffect` temizleme fonksiyonuyla aynı sorunun çözümü [Render Modeli ve Hook'lar](/tracks/react/render-modeli-ve-hooklar) dersinde; RxJS'te tek bir operatördür: `switchMap` ([RxJS ve Observable](/tracks/javascript/rxjs-ve-observable)).

## Tekrar kullanılabilir bir API istemcisi

`fetch` çağrılarını bileşenlere dağıtmak yerine temel URL'yi, kimlik doğrulama başlığını, zaman aşımını ve hata yönetimini **tek bir katmanda** toplayın:

```typescript
export class ApiError extends Error {
  constructor(public readonly status: number, public readonly body: unknown) {
    super(`HTTP ${status}`);
    this.name = 'ApiError';
  }
}

type RequestOptions = {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  query?: Record<string, string | number>;
  signal?: AbortSignal;
};

export function createApiClient(baseUrl: string, getToken: () => string | null) {
  async function request<T>(path: string, { method = 'GET', body, query, signal }: RequestOptions = {}): Promise<T> {
    const url = new URL(path, baseUrl);
    for (const [key, value] of Object.entries(query ?? {})) url.searchParams.set(key, String(value));

    const headers: Record<string, string> = { Accept: 'application/json' };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const token = getToken();
    if (token) headers.Authorization = `Bearer ${token}`;

    const response = await fetch(url, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: signal ?? AbortSignal.timeout(10_000),
    });

    const isJson = response.headers.get('Content-Type')?.includes('json');
    const data: unknown = isJson ? await response.json() : await response.text();
    if (!response.ok) throw new ApiError(response.status, data);   // tek yerde
    return data as T;
  }

  return {
    get: <T>(path: string, options?: Omit<RequestOptions, 'method' | 'body'>) => request<T>(path, options),
    post: <T>(path: string, body: unknown) => request<T>(path, { method: 'POST', body }),
    // put, patch, delete aynı biçimde
  };
}

// const api = createApiClient(API_URL, getToken);
// const user = await api.get<User>('/users/42');   // user: User
```

`data as T` bir **güven beyanıdır**, çalışma zamanında hiçbir şeyi doğrulamaz; sunucu farklı bir şekil döndürürse hata çok daha sonra ortaya çıkar. Sınırda gerçek doğrulama için Zod gibi bir şema kütüphanesi kullanılır (`UserSchema.parse(data)`). `401` geldiğinde oturumu yenileyip isteği bir kez tekrarlamak ya da giriş sayfasına yönlendirmek de bu katmanın işidir.

### Axios ve interceptor'lar

Axios aynı katmanı hazır sunar: 2xx dışındaki yanıtlarda **reddeder**, JSON'u kendisi çevirir, `timeout` seçeneği vardır ve her isteğin ya da yanıtın araya girilerek değiştirilmesi için **interceptor**'lar sağlar:

```javascript
const api = axios.create({ baseURL: 'https://api.example.com', timeout: 10_000 });

api.interceptors.request.use((config) => {
  const token = sessionStorage.getItem('token');
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});
```

Yanıt interceptor'ı (`api.interceptors.response.use(onSuccess, onError)`) da 401'de girişe yönlendirmek gibi merkezi işler içindir; hata işleyicisi hatayı yutmamalı, `Promise.reject(error)` döndürmelidir. Axios'ta iptal de `signal` ile yapılır; eski `CancelToken` kullanımdan kaldırılmıştır.

## Kimlik doğrulama

- **Bearer token:** `Authorization: Bearer <token>` başlığını istemci ekler. Token'ı `localStorage`'da tutmak, sayfadaki her betiğe (XSS) açıktır; bellekte tutmak daha güvenlidir ama sayfa yenilenince kaybolur.
- **Cookie:** sunucu `Set-Cookie` ile `HttpOnly; Secure; SameSite` bir oturum çerezi yazar; JavaScript onu okuyamaz, tarayıcı her isteğe kendisi ekler. `fetch` varsayılan olarak çerezleri yalnızca aynı kökene gönderir (`credentials: 'same-origin'`); API başka bir kökendeyse `credentials: 'include'` gerekir. Çerezlerle CSRF riski doğar; `SameSite=Lax` ya da `Strict` ve gerektiğinde CSRF token'ı bunu önler.

## CORS ve preflight

Tarayıcı, **aynı köken politikası** gereği bir sayfanın başka bir kökene (şema + alan adı + port) yaptığı isteğin yanıtını, sunucu izin vermedikçe JavaScript'e göstermez. CORS, sunucunun bu izni `Access-Control-Allow-Origin` gibi başlıklarla vermesidir.

- İstek "basit" değilse (`GET`/`HEAD`/`POST` dışında bir metot, `Authorization` gibi özel bir başlık ya da `application/json` gibi bir `Content-Type`), tarayıcı önce bir **preflight** `OPTIONS` isteği gönderir ve izin gelmezse asıl isteği hiç göndermez. `Access-Control-Max-Age` bu yanıtı önbelleğe alır.
- Çerezli isteklerde sunucu `Access-Control-Allow-Credentials: true` göndermeli ve köken olarak `*` değil, açık bir köken yazmalıdır.
- CORS **tarayıcının** uyguladığı bir kuraldır; `curl` ya da Postman onu umursamaz. Sunucuyu korumaz ve çözümü istemcide değil sunucudadır. Geliştirmede Vite'ın `server.proxy` ayarı gibi bir vekil sunucu da kullanılabilir.

## Önbellekleme

- **`Cache-Control`:** `max-age=60` (60 saniye taze), `no-cache` (kullanmadan önce sunucuya sor), `no-store` (hiç saklama), `private` (yalnızca tarayıcı saklasın).
- **`ETag`:** sunucu yanıtın sürümünü bir etiketle bildirir. Sonraki istekte tarayıcı `If-None-Match: "etiket"` gönderir; içerik değişmediyse sunucu gövdesiz bir `304 Not Modified` döndürür. Tarayıcı bunu HTTP önbelleğiyle kendiliğinden yapar; `fetch` size `200` ve önbellekteki gövdeyi verir.
- Aynı etiket yazmada iyimser eşzamanlılık için kullanılır: `PUT` isteğine `If-Match: "etiket"` eklenir; kaynak bu arada değiştiyse sunucu `412 Precondition Failed` döndürür ve başkasının değişikliği ezilmez.

## Sayfalama

| Yöntem | Örnek | Artı | Eksi |
| --- | --- | --- | --- |
| Offset | `?page=3&pageSize=20` | Basit; istenen sayfaya atlanır | Büyük offset'lerde yavaş; araya kayıt eklenirse öğeler kayar ya da tekrarlanır |
| İmleç (cursor) | `?cursor=eyJpZCI6NDJ9&limit=20` | Kararlı ve hızlı; sonsuz kaydırmaya uygun | Belirli bir sayfaya atlanamaz |

İmleçli API yanıtla birlikte bir sonraki imleci döndürür (`{ items, nextCursor }`); `nextCursor` boş geldiğinde liste bitmiştir.

React'te bu katmanın üstünde önbellek, tekilleştirme, yeniden deneme ve iptali TanStack Query üstlenir; bkz. [Durum Yönetimi ve Veri Çekme](/tracks/react/durum-yonetimi-ve-veri-cekme).

## Mülakatta sorulur

- **"`fetch` 404'te neden `catch`'e düşmüyor?"** Çünkü yalnızca ağ hatasında ve iptalde reddeder; HTTP hatası bir yanıttır. `response.ok` denetlenmeli.
- **"PUT ile PATCH farkı?"** PUT kaynağı bütünüyle değiştirir ve idempotenttir; PATCH kısmi günceller ve idempotent olması garanti değildir.
- **"CORS hatası alıyorum, nasıl çözersiniz?"** Hatanın tarayıcıdan geldiğini, sunucunun izin başlıklarını göndermesi gerektiğini, preflight'ı ve çerezli isteklerdeki `*` kısıtını anlatın.
- **"Hangi istekleri yeniden denersiniz?"** Geçici hataları, idempotent istekleri, üstel geri çekilme ve jitter ile; `Retry-After`'a uyarak.
- **"Arama kutusunda eski sonuçlar görünüyor."** Yarış durumu: önceki isteği iptal edin ya da yalnızca son isteğin yanıtını kabul edin.

## Özet

- Kaynaklar URL'lerle, işlemler metotlarla ifade edilir. GET, PUT, DELETE idempotenttir; POST değildir.
- `fetch` HTTP hatasında reddetmez: her zaman `response.ok` denetleyin.
- Zaman aşımı ve iptal için `AbortSignal.timeout` ve `AbortController`; ikisini `AbortSignal.any` birleştirir.
- Ağ, iptal, HTTP ve ayrıştırma hatalarını ayrı ele alın. Yalnızca geçici hataları ve idempotent istekleri yeniden deneyin.
- Çok sayıda isteği sınırlı eşzamanlılıkla çalıştırın; yarış durumunu iptal ya da "son istek kazanır" kuralıyla çözün.
- Temel URL, kimlik doğrulama, zaman aşımı ve hata yönetimini tek bir API istemcisi katmanında toplayın.
- CORS tarayıcı kuralıdır, çözümü sunucudadır. ETag ile hem önbellek hem iyimser eşzamanlılık sağlanır. Büyük listelerde imleçli sayfalama kararlıdır.
