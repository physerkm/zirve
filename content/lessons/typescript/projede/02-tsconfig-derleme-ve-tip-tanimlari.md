---
title: "TypeScript Projede: tsconfig, Derleme ve Tip Tanımları"
summary: Tip denetimi ile JavaScript üretmenin neden ayrı işler olduğu, strict ailesi ve onun dışında kalan önemli ayarlar, modül ayarları ve import type, enum yerine birleşim tipleri, .d.ts dosyaları ve @types paketleri, var olan tipleri genişletmek.
level: intermediate
---

Tip sistemi kadar, onu çevreleyen araçlar da mülakatta sorulur: "Vite projesinde tip hatası varken uygulama neden çalışıyor?", "`strict` neleri açar?", "`enum` kullanır mısınız?", "Tipi olmayan bir kütüphaneyi nasıl kullanırsınız?". Bu sorular, TypeScript'i gerçek bir projede kullanıp kullanmadığınızı ortaya çıkarır. Bu derste derleme hattını, `tsconfig.json`'ın önemli ayarlarını ve tip tanımlarını ele alıyoruz.

## Tip denetimi ile derleme ayrı işlerdir

`tsc` iki iş yapar: kodu **denetler** ve JavaScript **üretir**. Modern araçlar bu iki işi ayırır:

| Araç | Ne yapar | Tip denetler mi |
| --- | --- | --- |
| `tsc` | Denetler ve (istenirse) JavaScript üretir | Evet |
| Vite, esbuild, SWC, Babel | Tipleri siler, JavaScript üretir | **Hayır** |
| Node.js (tip silme) | `.ts` dosyasını tipleri silerek doğrudan çalıştırır | **Hayır** |

esbuild ve SWC her dosyayı tek başına, çok hızlı çevirir; bunun bedeli, tiplere hiç bakmamalarıdır. Bu yüzden Vite ile geliştirirken tip hatası olan kod tarayıcıda çalışmaya devam eder. Tip denetimi ayrı bir adımdır ve CI'da zorunlu olmalıdır:

```json
{
  "scripts": {
    "dev": "vite",
    "typecheck": "tsc --noEmit",
    "build": "tsc --noEmit && vite build"
  }
}
```

Proje başvuruları (project references) kullanan projelerde bu adım `tsc -b` olur. Zirve'nin kendi arayüzü de derlemeden önce `tsc -b` çalıştırır.

Dosyaları tek tek çeviren araçlar, başka dosyalara bakmadan anlaşılamayan söz dizimini işleyemez. `isolatedModules: true` bu durumları hata olarak gösterir; Vite şablonları bunu zaten açar.

Güncel Node.js sürümleri (23.6 ve sonrası; 22 serisinde 22.18'den itibaren) `.ts` dosyalarını tiplerini silerek doğrudan çalıştırabilir. Bu yalnızca **silinebilen** söz dizimiyle çalışır: `enum`, değer içeren `namespace` ve sınıf kurucusundaki parametre özellikleri (`constructor(private name: string)`) JavaScript kodu ürettiği için desteklenmez. TypeScript 5.8'deki `erasableSyntaxOnly` ayarı bu söz dizimini hata olarak gösterir.

## tsconfig'in önemli ayarları

`"strict": true` tek bir ayar değil, bir ailedir. Açtığı başlıca ayarlar:

| Ayar | Ne yakalar |
| --- | --- |
| `strictNullChecks` | `null`/`undefined` olabilecek değeri kontrol etmeden kullanmak |
| `noImplicitAny` | Tipi çıkarılamayan parametrenin sessizce `any` olması |
| `strictFunctionTypes` | Fonksiyon parametrelerinde güvensiz atamalar |
| `strictPropertyInitialization` | Kurucuda değer verilmeyen sınıf alanları |
| `useUnknownInCatchVariables` | `catch (error)` değişkeninin `any` yerine `unknown` olması |

`strict`'in **açmadığı** ama mülakatta sorulan ayarlar da vardır:

| Ayar | Ne yapar |
| --- | --- |
| `noUncheckedIndexedAccess` | `items[0]` ve `record[key]` sonucunu `T \| undefined` yapar; boş dizi ve eksik anahtar hataları derlemede yakalanır |
| `exactOptionalPropertyTypes` | `name?: string` alanına açıkça `undefined` yazmayı yasaklar; "hiç yok" ile "undefined" ayrılır |
| `noImplicitOverride` | Üst sınıftaki metodu ezen metotta `override` yazmayı zorunlu kılar |
| `noFallthroughCasesInSwitch` | `break` unutulmuş `case`'leri yakalar |

`noUncheckedIndexedAccess` en değerli olanıdır, çünkü `strict` açıkken bile şu kod derlenir ve boş dizide çöker:

```typescript
function firstName(users: User[]) {
  return users[0].name; // strict: derlenir. noUncheckedIndexedAccess: users[0] undefined olabilir.
}
```

`skipLibCheck: true` ise `node_modules` içindeki `.d.ts` dosyalarının denetimini atlar. Derlemeyi belirgin biçimde hızlandırır ve kütüphaneler arasındaki tip çakışmalarının sizin derlemenizi kırmasını önler; neredeyse her projede açıktır.

## Modül ayarları

İki ayar birbirine karıştırılır:

- **`target`**: Üretilen JavaScript'in hangi sürümde olacağı (`ES2022` gibi). `lib` ise hangi yerleşik tiplerin (`DOM`, `ES2023`) bilindiğini söyler.
- **`module`** ve **`moduleResolution`**: `import` satırlarının nasıl yazılacağı ve nasıl çözüleceği. Bir paketleyici (Vite, webpack) kullanan uygulamalar için `"moduleResolution": "bundler"`, doğrudan Node.js'te çalışan kod için `"module": "nodenext"` doğru seçimdir.

Yalnızca tip olarak kullanılan içe aktarmaları `import type` ile işaretlemek, derleyiciye "bunu çalışma zamanında arama" der:

```typescript
import type { User } from './types';
import { fetchUser, type FetchOptions } from './api';
```

`verbatimModuleSyntax: true` bu ayrımı zorunlu kılar: `import type` yazılmayan her içe aktarma çıktıda kalır, `import type` yazılan her içe aktarma silinir. Kural basit ve öngörülebilir olduğu için dosyaları tek tek çeviren araçlarla da sorunsuz çalışır.

## enum mı, birleşim mi?

`enum` TypeScript'in JavaScript kodu üreten az sayıdaki özelliğinden biridir ve birkaç tuzağı vardır:

```typescript
enum Status { Draft, Published, Archived }

Status.Published;      // 1: veritabanında ve JSON'da anlamsız bir sayı
Status[1];             // 'Published': sayısal enum'lar ters eşleme de üretir
Object.values(Status); // ['Draft', 'Published', 'Archived', 0, 1, 2]: altı öğe
```

Modern tercih, bir `as const` nesnesi ve ondan türetilen birleşim tipidir:

```typescript
const Status = {
  Draft: 'draft',
  Published: 'published',
  Archived: 'archived',
} as const;

type Status = (typeof Status)[keyof typeof Status]; // 'draft' | 'published' | 'archived'

Status.Published;      // 'published': okunur ve JSON'da anlamlı
Object.values(Status); // ['draft', 'published', 'archived']
```

Bu biçim silinebilen söz dizimidir, ek kod üretmez, değerler okunabilir kalır ve aynı adla hem değer hem tip olarak kullanılır. Yalnızca tip gerekiyorsa `type Status = 'draft' | 'published' | 'archived'` yeterlidir. `const enum` daha da sorunludur: dosyaları tek tek çeviren araçlar onu işleyemez.

## Tip tanımları: .d.ts ve @types

`.d.ts` dosyası yalnızca tip içerir, kod içermez. JavaScript ile yazılmış bir kütüphanenin TypeScript'te kullanılabilmesi için tipleri bu dosyalarla verilir. Üç durum vardır:

| Durum | Örnek | Ne yapılır |
| --- | --- | --- |
| Kütüphane kendi tiplerini taşır | `zod`, `@tanstack/react-query` | Hiçbir şey; `package.json`'daki `types` alanı yeterli |
| Tipler topluluk tarafından yazılmış | `lodash` → `@types/lodash` | `@types/...` paketi geliştirme bağımlılığı olarak kurulur (DefinitelyTyped) |
| Hiç tip yok | Eski, küçük bir paket | Kendi `.d.ts` dosyanızda modülü siz tanımlarsınız |

Tipi olmayan bir paket için en kısa yol şudur; ama bu, paketi tamamen `any` yapar:

```typescript
// src/types/legacy-chart.d.ts
declare module 'legacy-chart';
```

Daha iyisi, yalnızca kullandığınız kısmın tipini yazmaktır:

```typescript
declare module 'legacy-chart' {
  export function draw(element: HTMLElement, data: number[]): void;
}
```

## Var olan tipleri genişletmek

TypeScript'te aynı adlı `interface` tanımları **birleşir** (declaration merging). Bu, başkasının tipine alan eklemenin yoludur:

```typescript
// src/types/global.d.ts
export {}; // Dosyayı bir modül yapar.

declare global {
  interface Window {
    analytics: { track(event: string, data?: Record<string, unknown>): void };
  }
}
```

Bir modül dosyasının içinde `interface Window { ... }` yazmak işe yaramaz: o, modüle ait **yeni** bir `Window` tipi tanımlar, globaldeki ile birleşmez. Global tipe ekleme `declare global` içinde yapılır.

Aynı yöntem bir kütüphanenin tipine de uygulanır (module augmentation). Örneğin Express'te kimlik doğrulama ara katmanının isteğe eklediği kullanıcı şöyle tanıtılır:

```typescript
declare module 'express-serve-static-core' {
  interface Request {
    user?: { id: string; roles: string[] };
  }
}
```

`(window as any).analytics` ya da `// @ts-ignore` ile geçiştirmek tipi bir kez susturur; aynı sorun her kullanım yerinde tekrar çıkar ve yazım hataları yakalanmaz.

## Mülakatta sorulur

- **"Vite projesinde tip hatası varken uygulama neden çalışıyor?"** Vite (esbuild) tipleri yalnızca siler, denetlemez. Tip denetimi `tsc --noEmit` ile ayrı bir adımdır ve CI'da zorunlu olmalıdır.
- **"`strict` neleri açar, hangi ayarları ayrıca açarsınız?"** `strictNullChecks`, `noImplicitAny` ve ailesi. Ek olarak `noUncheckedIndexedAccess`; kod tabanı uygunsa `exactOptionalPropertyTypes`.
- **"`enum` kullanır mısınız?"** Genellikle hayır: `as const` nesnesi ve birleşim tipi kod üretmez, okunur değerler taşır ve tip silen araçlarla sorunsuz çalışır.
- **"Tipi olmayan bir kütüphaneyi nasıl kullanırsınız?"** Önce `@types` paketine bakarım; yoksa kendi `.d.ts` dosyamda yalnızca kullandığım kısmı `declare module` ile tanımlarım.
- **"`window`'a özel bir alanı nasıl tiplersiniz?"** Bir `.d.ts` dosyasında `declare global { interface Window { ... } }` ile; `as any` ile değil.

## Özet

- Tip denetimi ile JavaScript üretmek ayrı işlerdir; Vite, esbuild ve Node.js tipleri siler ama denetlemez. `tsc --noEmit` CI'da zorunlu olmalıdır.
- `strict` bir ailedir; `noUncheckedIndexedAccess` onun dışında kalan en değerli ayardır.
- Paketleyicili uygulamalarda `"moduleResolution": "bundler"`; yalnızca tip olan içe aktarmalar `import type` ile.
- `enum` yerine `as const` nesnesi ve ondan türetilen birleşim tipi.
- Tipler kütüphaneden, `@types` paketinden ya da kendi `.d.ts` dosyanızdan gelir.
- Var olan tipler `interface` birleşmesiyle genişletilir: globaller için `declare global`, kütüphaneler için `declare module`.
