---
title: Modüller ve Temiz Kod
summary: ES modülleri ve CommonJS farkı, döngüsel bağımlılıklar, modül sınırlarını çizmek, yeniden kullanılabilir ve okunur kod yazmak, kod kokuları ve refaktör, ESLint ve Prettier ile standartlar, JSDoc ya da TypeScript ile sözleşme.
minutes: 19
level: intermediate
---

İlanlardaki "modüler, yeniden kullanılabilir, okunabilir kod" ifadesi mülakatta iki biçimde sınanır: modül sisteminin nasıl çalıştığına dair sorular ve "şu kodu refaktör edin" alıştırmaları. Bu ders ikisini de kapsar.

## ES modülleri

Her dosya bir modüldür. Modülün **kendi kapsamı** vardır: üst düzeyde tanımlanan değişkenler global olmaz, yalnızca `export` edilenler dışarıdan görünür. Modüller her zaman **katı kipte** çalışır, üst düzeyde `this` `undefined` olur ve bir modül kaç kez içe aktarılırsa aktarılsın **bir kez** değerlendirilir (sonraki içe aktarmalar aynı örneği alır).

```javascript
// math.js
export const PI = 3.14159;
export function area(r) { return PI * r * r; }
export default function format(n) { return n.toFixed(2); }

// app.js
import format, { area, PI as pi } from './math.js';  // default + named, yeniden adlandırma
import * as math from './math.js';                    // ad alanı nesnesi: math.area, math.default
```

**Named mı, default mu?** Named export'un adı sabittir: düzenleyici otomatik içe aktarabilir, yeniden adlandırma araçları her yeri bulur, yanlış yazılmış bir ad modül yüklenirken hata verir. Default export her dosyada farklı bir adla içe aktarılabilir ve bu tutarsızlık büyür. Pek çok ekip yalnızca named export kullanır; default export'u çerçevenin istediği yerlere (ör. sayfa bileşenleri, `React.lazy`) bırakır.

İçe aktarılan adlar değerin kopyası değil, **canlı ve salt okunur bağlardır**:

```javascript
// counter.js
export let count = 0;
export function increment() { count++; }

// main.js
import { count, increment } from './counter.js';
increment();
console.log(count);   // 1: bağ canlıdır, güncel değeri gösterir
count = 5;            // TypeError: Assignment to constant variable.
```

### Dinamik import

`import()` bir fonksiyon gibi çağrılır ve modülü yükleyen bir **Promise** döndürür. Paketleyiciler (Vite, webpack) bunu görünce modülü ayrı bir parçaya böler; kod yalnızca gerektiğinde indirilir.

```javascript
button.addEventListener('click', async () => {
  const { renderChart } = await import('./chart.js');  // ilk tıklamada indirilir
  renderChart(data);
});
```

### CommonJS'ten farkı

| | ES modülleri (ESM) | CommonJS (CJS) |
| --- | --- | --- |
| Sözdizimi | `import` / `export` | `require()` / `module.exports` |
| Çözümleme | **Statik**: bağımlılıklar kod çalışmadan bilinir | Dinamik: `require` sıradan bir fonksiyon çağrısıdır |
| İçe aktarılan değer | Canlı, salt okunur bağ | `module.exports` nesnesi; yapı bozma ile alınan değer kopyadır |
| Tree shaking | Mümkün (kullanılmayan export'lar atılır) | Pratikte zor |
| Üst düzey `await` | Var | Yok |
| Node.js'te | `.mjs` ya da `package.json` içinde `"type": "module"` | `.cjs` ya da varsayılan |

Yukarıdaki `counter` örneğini CommonJS ile yazıp `const { count, increment } = require('./counter.cjs')` dersek `increment()` sonrasında `count` hâlâ `0` okunur: yapı bozma, o anki değeri kopyalamıştır. Yeni kodda ESM kullanın. Güncel Node.js sürümleri (22.12 ve sonrası) üst düzey `await` içermeyen bir ES modülünü `require` ile de yükleyebilir.

### Döngüsel bağımlılıklar

`a.js`, `b.js`'i; `b.js` de `a.js`'i içe aktarıyorsa döngü vardır. ESM döngüyü çözer, ama modüllerden biri diğeri değerlendirilmeden önce çalışır:

```javascript
// a.js (giriş noktası)
import { b } from './b.js';
export const a = 'A';

// b.js: a.js'ten önce değerlendirilir
import { a } from './a.js';
console.log(a);   // ReferenceError: Cannot access 'a' before initialization
```

`a` henüz geçici ölü bölgededir ([Kapsam, Closure ve this](/tracks/javascript/kapsam-closure-ve-this)). CommonJS'te aynı durum hata vermez, yarım doldurulmuş bir `exports` nesnesinden sessizce `undefined` okunur. Çözüm, döngüyü kırmaktır: iki modülün paylaştığı parçayı üçüncü bir modüle taşıyın ya da bağımlılığın yönünü tek tarafa çevirin. Döngü genellikle modül sınırlarının yanlış çizildiğinin işaretidir.

## Modüler tasarım

- **Tek sorumluluk:** bir modülün değişmek için tek bir sebebi olmalı. `utils.js` adında her şeyi toplayan dosya bunun tersidir.
- **Yüksek uyum, düşük bağlılık:** birlikte değişen kod bir arada durur (uyum); modüller birbirinin iç ayrıntısını bilmez (bağlılık).
- **Küçük genel yüzey:** yalnızca dışarıya gerekeni export edin. Export edilmeyen her şey modüle özeldir; modül kapsamı kapsüllemenin kendisidir.
- **Bağımlılıkları dışarıdan alın:** modül, kullandığı servisleri kendisi kurmasın; parametre olarak alsın.

```javascript
// Önce: HTTP istemcisine ve sistem saatine kilitli, test edilmesi zor
import { http } from './http.js';
export function placeOrder(order) {
  return http.post('/orders', { ...order, createdAt: new Date().toISOString() });
}

// Sonra: bağımlılıklar dışarıdan veriliyor
export function createOrderService({ http, now = () => new Date() }) {
  return {
    placeOrder: (order) => http.post('/orders', { ...order, createdAt: now().toISOString() }),
  };
}
// Testte: createOrderService({ http: fakeHttp, now: () => new Date('2026-01-01') })
```

Bunlar [SOLID İlkeleri](/tracks/cs-temelleri/solid-ilkeleri) dersindeki tek sorumluluk (S) ve bağımlılığın tersine çevrilmesi (D) ilkelerinin JavaScript'teki karşılıklarıdır. JavaScript'te arayüz yerine nesnenin **şekli** yeterlidir: `fakeHttp`, `post` metodu olan herhangi bir nesne olabilir; sınıf hiyerarşisi gerekmez.

## Yeniden kullanılabilir kod

**Saf fonksiyon**, aynı girdiye her zaman aynı çıktıyı verir ve dışarıda hiçbir şeyi değiştirmez (yan etkisi yoktur). Test etmesi, önbelleğe alması ve yeniden kullanması en kolay kod budur.

**Yüksek mertebeden fonksiyonlar** fonksiyon alır ya da döndürür; küçük fonksiyonları **kompozisyonla** birleştirmeyi sağlarlar:

```javascript
const pipe = (...fns) => (x) => fns.reduce((acc, fn) => fn(acc), x);

const slugify = pipe(
  (s) => s.trim(),
  (s) => s.toLowerCase(),
  (s) => s.replace(/\s+/g, '-'),
);

console.log(slugify('  Merhaba Dünya  '));   // "merhaba-dünya"
```

**Yapılandırma nesneleri:** `createUser('Ada', true, false, 3)` çağrısında `true`'nun ne demek olduğu okunmaz ve parametre sırası bir sözleşmeye dönüşür. Seçenekleri adlandırılmış bir nesneyle, varsayılan değerlerle alın: `function createUser(name, { isAdmin = false, maxSessions = 3 } = {})` tanımı `createUser('Ada', { isAdmin: true })` diye çağrılır; okunur, sıra önemsizdir ve yeni seçenek eklemek mevcut çağrıları bozmaz.

### DRY'ın sınırı

DRY (kendini tekrar etme) **bilgi** tekrarı içindir: aynı iş kuralı iki yerde yazılırsa biri güncellenip diğeri unutulur. Yalnızca bugün birbirine benzeyen iki kodu birleştirmek ise farklı yönlere değişmeleri gerektiğinde **yanlış soyutlama** üretir: ortak fonksiyon her yeni durum için bir boolean parametre daha alır ve kimse ona dokunmaya cesaret edemez. Sandi Metz'in deyişiyle: "Yanlış soyutlama, tekrardan daha pahalıdır." Pratik kural: üçüncü tekrarı görünce soyutlayın; yanlış bir soyutlamayı fark edince kodu yeniden kopyalayıp ayırmaktan çekinmeyin.

## Okunabilirlik

- **Anlamlı adlar:** `d` yerine `elapsedDays`; boolean'lar için `is`, `has`, `can` önekleri; fonksiyonlar için fiiller (`fetchOrders`, `isExpired`).
- **Küçük fonksiyonlar:** tek iş, tek soyutlama düzeyi. Bir bloğun üstüne açıklayıcı yorum yazma isteği, o bloğun adlandırılmış bir fonksiyon olmak istediğini gösterir.
- **Erken dönüş:** geçersiz durumları başta eleyin; asıl yol iç içe `if`'lerin dibinde kalmasın.
- **Sihirli sayılar yok:** `0.9`, `500` gibi değerler adlandırılmış sabit olsun.
- **Yan etkileri sınırlayın:** hesaplamayı saf fonksiyonlarda yapın; ağ, DOM ve depolama gibi etkileri kenarlarda toplayın.
- **Değişmezlik:** girdiyi değiştirmeyin, yeni değer döndürün. Bazı dizi metotları diziyi **yerinde** değiştirir:

```javascript
const scores = [3, 1, 2];
const sorted = scores.toSorted((a, b) => a - b);   // ES2023: yeni dizi döndürür
console.log(sorted, scores);                        // [1, 2, 3] [3, 1, 2]

scores.sort((a, b) => a - b);                       // yerinde sıralar
console.log(scores);                                // [1, 2, 3]
```

`sort`, `reverse` ve `splice` diziyi değiştirir; `toSorted`, `toReversed`, `toSpliced` ve `with` değiştirmez. Nesneler için yayma (`{ ...user, name }`) sığ kopya, `structuredClone` derin kopya üretir.

## Kod kokuları ve refaktör

Kod kokusu, kesin bir hata değil, daha derin bir tasarım sorununun belirtisidir.

| Koku | Tipik düzeltme |
| --- | --- |
| Uzun fonksiyon | Parçaları adlandırılmış fonksiyonlara çıkarmak |
| Uzun parametre listesi, boolean bayrak | Yapılandırma nesnesi ya da iki ayrı fonksiyon |
| Derin iç içe koşullar | Erken dönüş, koşulu fonksiyona çıkarmak |
| Tekrarlanan iş kuralı | Tek bir yerde toplamak |
| Her şeyi bilen modül (`utils.js`, `helpers.js`) | Sorumluluğa göre bölmek |
| Ölü kod, yorum satırına alınmış kod | Silmek (geçmişi Git saklar) |

Refaktör **davranışı değiştirmez**; bu yüzden önce test yazılır, sonra küçük adımlarla ilerlenir. Önce:

```javascript
function calc(o, t) {
  let r = 0;
  if (o) {
    if (o.items.length > 0) {
      for (let i = 0; i < o.items.length; i++) r += o.items[i].price * o.items[i].quantity;
      if (t === 1) r = r * 0.9;
      if (r < 500) r += 39.9;
    }
  }
  return r;
}
```

Sonra: anlamlı adlar, sabitler, erken dönüş, bayrak yerine adlandırılmış seçenek ve saf bir yardımcı.

```javascript
const MEMBER_DISCOUNT = 0.1;
const FREE_SHIPPING_THRESHOLD = 500;
const SHIPPING_FEE = 39.9;

const subtotal = (items) => items.reduce((sum, item) => sum + item.price * item.quantity, 0);

function orderTotal(order, { isMember = false } = {}) {
  if (!order?.items.length) return 0;
  const total = subtotal(order.items) * (isMember ? 1 - MEMBER_DISCOUNT : 1);
  return total < FREE_SHIPPING_THRESHOLD ? total + SHIPPING_FEE : total;
}

console.log(orderTotal({ items: [{ price: 100, quantity: 3 }] }, { isMember: true }));   // 309.9
```

Gerçek bir uygulamada para kayan noktalı sayıyla değil, kuruş cinsinden tamsayıyla tutulur; mülakatta bunu söylemek artı puandır.

## Kod standartları için araçlar

- **ESLint:** statik analiz. Kullanılmayan değişkenleri, `==` kullanımını, beklenmeyen Promise'leri (typescript-eslint'in tip bilgili kurallarıyla) yakalar. ESLint 9'dan beri yapılandırma tek bir `eslint.config.js` dosyasıdır (flat config).
- **Prettier:** yalnızca biçimlendirme. Tartışmayı bitirir: girinti ve tırnak kararını araç verir. ESLint'in biçim kurallarıyla çakışmaması için `eslint-config-prettier` eklenir.
- **EditorConfig:** `.editorconfig` dosyası; farklı düzenleyicilerde girinti, satır sonu ve karakter kodlamasını eşitler.
- **Otomasyon:** `lint-staged` ve `husky` ile commit öncesinde, CI'da her PR'da `eslint .` ve `prettier --check .` çalıştırın. Kural, makine denetlemedikçe kural değildir.

```javascript
// eslint.config.js
import js from '@eslint/js';
import { defineConfig } from 'eslint/config';
import tseslint from 'typescript-eslint';
import prettier from 'eslint-config-prettier/flat';

export default defineConfig(
  js.configs.recommended,
  tseslint.configs.recommended,
  { rules: { eqeqeq: 'error', 'no-console': 'warn' } },
  prettier,                          // biçim kurallarını kapatır; en sonda olmalı
);
```

## Sözleşme: JSDoc ya da TypeScript

Bir modülün dışa açtığı fonksiyonlar bir sözleşmedir: ne alır, ne döndürür, ne zaman hata fırlatır. JavaScript projesinde bunu JSDoc ile yazıp dosyanın başına `// @ts-check` ekleyerek TypeScript denetleyicisini düzenleyicide çalıştırabilirsiniz:

```javascript
// @ts-check

/**
 * Sepetin ara toplamını hesaplar.
 * @param {{ price: number, quantity: number }[]} items
 * @returns {number}
 */
export const subtotal = (items) => items.reduce((sum, item) => sum + item.price * item.quantity, 0);
```

TypeScript'te aynı sözleşme dilin parçasıdır ve derleme hatası olarak denetlenir: `export function subtotal(items: { price: number; quantity: number }[]): number`. Yeni projelerde TypeScript tercih edilir; ayrıntılar [TypeScript tip sistemi](/tracks/typescript/tip-sistemi) dersinde.

## Mülakatta sorulur

- **"ES modülleri ile CommonJS farkı?"** Statik ve dinamik çözümleme, canlı bağ ve değer kopyası, tree shaking, üst düzey `await`. Bir cümleyle: ESM, araçların kodu çalıştırmadan analiz edebilmesi için tasarlanmıştır.
- **"Temiz kod sizin için ne demek?"** Soyut tanım yerine somut uygulamalar: okuyanın niyeti anlayabildiği adlar, küçük ve saf fonksiyonlar, erken dönüş, makinenin denetlediği standartlar ve kodun testlerle korunması.
- **"Şu fonksiyonu refaktör edin."** Önce davranışı sabitleyen bir test isteyin ya da yazın. Sonra adlar, sabitler, erken dönüş, fonksiyon çıkarma. Her adımın neyi kolaylaştırdığını söyleyin.
- **"Ne zaman soyutlarsınız?"** Bilgi tekrarında hemen; yalnızca görüntü benzerliğinde üçüncü tekrarda. Yanlış soyutlamanın maliyetini anlatın.

## Özet

- Her dosya kendi kapsamı olan, katı kipte ve bir kez değerlendirilen bir modüldür. İçe aktarılan adlar canlı ve salt okunurdur.
- ESM statiktir: tree shaking ve üst düzey `await` buna dayanır. Dinamik `import()` kod bölmeyi sağlar.
- Döngüsel bağımlılık ESM'de geçici ölü bölge hatasına yol açabilir; paylaşılan parçayı ayrı bir modüle taşıyın.
- Tek sorumluluk, yüksek uyum, düşük bağlılık, küçük genel yüzey, dışarıdan alınan bağımlılıklar.
- Saf fonksiyonlar, kompozisyon ve yapılandırma nesneleri yeniden kullanımı kolaylaştırır; yanlış soyutlama tekrardan pahalıdır.
- Standartları ESLint, Prettier ve EditorConfig ile makineye denetletin; sözleşmeyi JSDoc ya da TypeScript ile yazın.
