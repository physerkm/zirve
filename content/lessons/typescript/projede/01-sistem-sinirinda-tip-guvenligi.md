---
title: Sistem Sınırında Tip Güvenliği
summary: Tiplerin çalışma zamanında neden olmadığı, verinin uygulamaya girdiği sınırlar, tip koruyucular (value is T), doğrulama fonksiyonları (asserts), "ayrıştır, yalnızca doğrulama" ilkesi, Zod ile şemadan tip türetmek ve catch'teki unknown hatayı güvenle ele almak.
level: intermediate
---

TypeScript, kodunuzun **kendi içinde** tutarlı olduğunu kanıtlar. Ama bir uygulamanın verisi çoğunlukla dışarıdan gelir: API yanıtı, form, `localStorage`, URL, ortam değişkenleri. Derleyici bu verinin ne olduğunu bilemez. Mülakatta "TypeScript kullanıyorsunuz, o zaman API'den yanlış veri gelirse ne olur?" sorusu tam olarak bu boşluğu yoklar. Bu derste verinin uygulamaya girdiği sınırı nasıl güvenli hale getireceğinizi ele alıyoruz.

## Tipler çalışma zamanında yoktur

TypeScript derlenince bütün tipler silinir; tarayıcıda çalışan şey düz JavaScript'tir. Bu yüzden şu kod derlenir ama hiçbir şeyi garanti etmez:

```typescript
interface User {
  id: number;
  name: string;
  address: { city: string };
}

const response = await fetch('/api/users/1');
const user = (await response.json()) as User; // json() any döndürür; "as" yalnızca bir beyan
console.log(user.address.city); // Sunucu address göndermezse: TypeError
```

`as User` bir **tip iddiasıdır** (type assertion): "bana güven, bu bir User" demektir. Derleyici iddiayı denetlemez ve çalışma zamanında hiçbir kod üretmez. Sunucu alanın adını değiştirdiğinde, alanı `null` gönderdiğinde ya da hata sayfası döndürdüğünde hata, verinin geldiği yerde değil, çok daha sonra ve ilgisiz bir satırda ortaya çıkar.

## Sınır nerede?

Uygulamanın içi tiplerle korunur; risk, verinin **içeri girdiği** noktalardadır:

| Sınır | Neden güvenilmez |
| --- | --- |
| API yanıtları (`fetch`, WebSocket) | Sunucu değişebilir, hata döndürebilir, eski sürümde kalabilir |
| `JSON.parse` | `any` döndürür; içerik her şey olabilir |
| `localStorage`, çerezler | Eski bir sürümün yazdığı ya da kullanıcının değiştirdiği veri |
| URL ve sorgu parametreleri | Kullanıcı elle yazabilir |
| Form verisi (`FormData`) | Değerler her zaman dizgidir |
| Ortam değişkenleri | Eksik ya da yanlış yazılmış olabilir |
| `catch` bloğu | Fırlatılan şey `Error` olmak zorunda değildir |

İlke basittir: **veriyi sınırda bir kez doğrulayın, içeride tiplere güvenin.** Doğrulama içeriye dağılırsa her fonksiyon aynı şüpheyi tekrar eder; hiç yapılmazsa tipler yalan söyler.

## Tip koruyucular

Sınırdan gelen değerin tipi `any` değil `unknown` olmalıdır: `unknown` üzerinde hiçbir işlem yapılamaz, önce daraltmak gerekir. Bunun aracı **tip koruyucu** (type guard), yani dönüş tipi `value is T` olan bir fonksiyondur:

```typescript
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isUser(value: unknown): value is User {
  return (
    isRecord(value) &&
    typeof value.id === 'number' &&
    typeof value.name === 'string' &&
    isRecord(value.address) &&
    typeof value.address.city === 'string'
  );
}

const data: unknown = await response.json();
if (!isUser(data)) throw new Error('Beklenmeyen yanıt biçimi');
data.address.city; // Burada data: User
```

`value is User` derleyiciye "bu fonksiyon `true` dönerse değer `User`'dır" der. Dikkat: derleyici fonksiyonun gövdesinin bu sözü tuttuğunu **denetlemez**. Yanlış yazılmış bir tip koruyucu, `as` kadar tehlikelidir. Bu yüzden tip koruyucular küçük tutulur ve test edilir.

`Array.prototype.filter` de tip koruyucu kabul eder: `items.filter((item): item is Product => item !== null)` sonucun tipini `Product[]` yapar. TypeScript 5.5'ten beri basit durumlarda bu dönüş tipi kendiliğinden çıkarılır.

## Doğrulama fonksiyonları: asserts

Bazen `if` yerine "değilse dur" demek istersiniz. Dönüş tipi `asserts value is T` olan fonksiyon, normal dönerse değerin `T` olduğunu, değilse fırlattığını söyler; çağrıdan sonraki satırlarda değer daralır:

```typescript
function assertIsUser(value: unknown): asserts value is User {
  if (!isUser(value)) throw new Error('Beklenmeyen yanıt biçimi');
}

const data: unknown = await response.json();
assertIsUser(data);
data.name; // Burada data: User
```

Sık yapılan hata, tip koruyucunun sonucunu kullanmamaktır: `isUser(data);` tek başına bir satırda hiçbir şeyi daraltmaz, çünkü `boolean` sonuç bir koşulda kullanılmadı. Daraltma ya `if (isUser(data))` ile ya da `asserts` imzalı bir fonksiyonla olur.

Bir ok fonksiyonunu `asserts` olarak kullanacaksanız değişkenin tipini açıkça yazmanız gerekir (`const assertUser: (v: unknown) => asserts v is User = ...`); yoksa derleyici çağrıyı reddeder.

## Ayrıştır, yalnızca doğrulama

"Parse, don't validate" (ayrıştır, yalnızca doğrulama) ilkesi şunu söyler: doğrulama fonksiyonu `boolean` döndürüp veriyi olduğu gibi bırakmasın; veriyi **daha kesin bir tipe çevirip** döndürsün. Böylece "doğrulandı mı?" bilgisi tipin kendisinde taşınır:

```typescript
type Email = string & { readonly __brand: 'Email' };

function parseEmail(input: string): Email | null {
  const value = input.trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) ? (value as Email) : null;
}

function sendWelcome(to: Email) { /* ... */ } // Doğrulanmamış bir dizgi buraya giremez.
```

Ayrıştırma aynı zamanda **normalleştirir**: boşlukları kırpar, harfleri küçültür, `"42"`'yi `42` yapar, eksik isteğe bağlı alanlara varsayılan değer verir. İçerideki kod artık bu ayrıntıları bilmek zorunda kalmaz. Markalı tiplerin ayrıntısı "İleri Tipler" dersindedir.

## Zod ile şema

Elle yazılan tip koruyucunun iki sorunu vardır: uzun sürer ve `interface` ile zamanla birbirinden kopar. Biri alan ekler, öbürü unutulur. **Zod** gibi şema kütüphaneleri bunu tersine çevirir: şemayı bir kez yazarsınız, **tipi şemadan türetirsiniz**:

```typescript
import { z } from 'zod';

const UserSchema = z.object({
  id: z.number().int().positive(),
  name: z.string().min(1),
  email: z.email(),
  role: z.enum(['admin', 'editor', 'viewer']).default('viewer'),
  address: z.object({ city: z.string() }).optional(),
});

type User = z.infer<typeof UserSchema>; // Tip şemadan gelir; ikisi kopamaz.

const result = UserSchema.safeParse(await response.json());
if (!result.success) {
  console.error(result.error.issues); // Hangi alan, neden geçersiz
  throw new Error('Beklenmeyen yanıt biçimi');
}
const user = result.data; // user: User, varsayılanlar uygulanmış
```

`parse` geçersiz veride fırlatır, `safeParse` ise sonucu bir nesne olarak döndürür. Form verisi gibi dizgi gelen yerlerde `z.coerce.number()` değeri sayıya çevirir. Aynı şema hem istemcide hem Node.js sunucusunda kullanılabilir. Valibot ve ArkType aynı fikrin başka uygulamalarıdır; daha küçük paket boyutu isteyenler bunları seçer.

## Hatalar da bir tiptir

`strict` açıkken `catch` bloğundaki değişkenin tipi `unknown`'dur (`useUnknownInCatchVariables`). Çünkü JavaScript'te her şey fırlatılabilir: `throw 'olmadı'`, `throw { code: 42 }`, `throw null`. `error.message` yazmadan önce daraltmak gerekir:

```typescript
try {
  await save();
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  showToast(message);
}
```

Beklenen hatalar için (doğrulama hatası, bulunamadı, yetkisiz) fırlatmak yerine sonucu bir **ayrımcı birleşim** olarak döndürmek de yaygın bir tercihtir. Böylece hata, imzada görünür ve çağıran onu ele almadan değere ulaşamaz:

```typescript
type Result<T, E = string> = { ok: true; value: T } | { ok: false; error: E };

function parseAge(input: string): Result<number> {
  const age = Number(input);
  return Number.isInteger(age) && age >= 0 ? { ok: true, value: age } : { ok: false, error: 'Geçersiz yaş' };
}
```

Fırlatmak beklenmeyen durumlar için kalır: programcı hatası, ağın kopması, bozuk yapılandırma.

## Mülakatta sorulur

- **"TypeScript çalışma zamanında tip denetimi yapar mı?"** Hayır; tipler derlemede silinir. Dışarıdan gelen veri sınırda ayrıca doğrulanmalıdır.
- **"`as` ile tip koruyucu arasındaki fark nedir?"** `as` hiçbir kod üretmeyen bir iddiadır. Tip koruyucu çalışma zamanında gerçekten denetler, ama gövdesinin doğruluğu yine sizin sorumluluğunuzdadır.
- **"API yanıtlarını nasıl doğrularsınız?"** `unknown` olarak alıp bir şemayla (Zod gibi) ayrıştırırım; tipi şemadan türetirim. Doğrulama veri katmanında bir kez yapılır.
- **"`catch (error)` içinde neden `error.message` yazamıyorum?"** Değişken `unknown`'dur; `instanceof Error` ile daraltmak gerekir.
- **"`any` ile `unknown` farkı nedir?"** `any` denetimi kapatır; `unknown` her şeyi kabul eder ama daraltmadan kullanılamaz. Sınırda doğru tip `unknown`'dur.

## Özet

- Tipler çalışma zamanında yoktur; `as` hiçbir şeyi denetlemez.
- Veri sınırda bir kez doğrulanır: API, `JSON.parse`, depolama, URL, form, ortam değişkenleri ve `catch`.
- Sınırdaki değer `unknown` olarak alınır; `value is T` tip koruyucuları ve `asserts value is T` doğrulama fonksiyonları onu daraltır.
- Ayrıştırma, veriyi daha kesin bir tipe çevirir ve normalleştirir; doğrulama bilgisi tipte taşınır.
- Zod gibi şemalarla tip şemadan türetilir (`z.infer`), böylece ikisi birbirinden kopmaz.
- `catch` değişkeni `unknown`'dur; beklenen hatalar `Result` gibi bir ayrımcı birleşimle döndürülebilir.
