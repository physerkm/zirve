---
title: npm ve Paket Yönetimi
summary: package.json alanları, semantik sürümleme ve ^/~ aralıkları, lock dosyası, npm install ile npm ci farkı, npm scripts, npx, node_modules çözümlemesi, tedarik zinciri güvenliği, workspaces, yarn ve pnpm, paket yayınlamak.
minutes: 20
level: intermediate
---

Modern önyüz projelerinin hepsi bir paket yöneticisiyle başlar: React, Vite, test araçları, lint kuralları npm üzerinden gelir. Mülakatta "`^` ile `~` farkı nedir?", "CI'da neden `npm ci`?" ya da "lock dosyasını commit'ler misin?" gibi sorular sık çıkar. Bunların arkasında tek bir fikir var: **aynı kodun her makinede aynı bağımlılıklarla çalışması.**

## package.json

Projenin kimliği, betikleri ve bağımlılık listesidir:

```json
{
  "name": "@acme/order-panel",
  "version": "1.4.2",
  "private": true,
  "type": "module",
  "engines": { "node": ">=22" },
  "scripts": {
    "dev": "vite",
    "build": "tsc -b && vite build",
    "test": "vitest run",
    "lint": "eslint ."
  },
  "dependencies": {
    "react": "^19.3.1",
    "react-dom": "^19.3.1"
  },
  "devDependencies": {
    "typescript": "~6.0.0",
    "vite": "^8.3.8",
    "vitest": "^5.1.0"
  }
}
```

- **`name`:** küçük harf, URL'de kullanılabilir. `@acme/` bir **kapsamdır** (scope): kurum ya da kullanıcı adına ayrılmış ad alanı.
- **`version`:** semantik sürüm. Yalnızca yayınlanan paketler için gerçekten önemlidir.
- **`private: true`:** `npm publish` bu paketi reddeder. Uygulamalar için yanlışlıkla yayınlamaya karşı sigortadır.
- **`type: "module"`:** paketteki `.js` dosyaları ES modülü (`import`/`export`) olarak yüklenir; CommonJS gereken dosya `.cjs` uzantısı alır. Alan yoksa `.js` dosyaları CommonJS kabul edilir (yeni Node sürümleri `import` sözdizimini görünce ESM'ye geçebilir, ama açıkça yazmak en iyisidir).
- **`engines`:** desteklenen Node sürümü. npm varsayılan olarak yalnızca **uyarı** verir; `.npmrc` içinde `engine-strict=true` ile hataya dönüşür.
- **`scripts`:** `npm run <ad>` ile çalışan komutlar (aşağıda).

### Bağımlılık türleri

| Alan | Ne için | Kim kurar |
| --- | --- | --- |
| `dependencies` | Çalışma anında gereken paketler (`react`, `express`) | Proje ve paketinizi kuran herkes |
| `devDependencies` | Yalnızca geliştirme ve derlemede gerekenler (`vite`, `eslint`, `vitest`) | Yalnızca proje; `npm ci --omit=dev` ile atlanır |
| `peerDependencies` | "Bununla çalışırım ama kendi kopyamı getirmem" (`react` için bir bileşen kütüphanesi) | Paketi kullanan uygulama |
| `optionalDependencies` | Kurulamazsa da kurulum bozulmasın (platforma özgü ikili dosyalar) | Mümkünse |

`peerDependencies` neden var? Bir bileşen kütüphanesi `react`'i `dependencies`'e koysaydı uygulamada **iki React kopyası** oluşabilirdi ve hook'lar "Invalid hook call" hatası verirdi. Peer bağımlılık, uygulamanın kendi kopyasının kullanılmasını sağlar. npm 7'den beri peer bağımlılıklar otomatik kurulur; sürümler çakışırsa `ERESOLVE` hatası alırsınız. `--legacy-peer-deps` bu kontrolü kapatır, ama çözüm değil, yamadır.

Not: Vite ile paketlenen bir önyüz uygulamasında her şey sonunda tek pakete girer; ayrım daha çok bir düzen meselesidir. Node.js sunucusunda ise `--omit=dev` üretim imajını küçültür ve saldırı yüzeyini daraltır.

## Semantik sürümleme

`MAJOR.MINOR.PATCH`: **major** geriye uyumsuz değişiklik, **minor** geriye uyumlu yeni özellik, **patch** geriye uyumlu hata düzeltmesi.

| Yazım | Anlamı | Kabul eder | Kabul etmez |
| --- | --- | --- | --- |
| `1.4.2` | Tam olarak bu sürüm | 1.4.2 | 1.4.3 |
| `^1.4.2` | Major sabit | 1.4.3, 1.9.0 | 2.0.0 |
| `~1.4.2` | Major ve minor sabit | 1.4.9 | 1.5.0 |
| `^0.4.2` | 0.x'te minor "major" sayılır | 0.4.7 | 0.5.0 |
| `>=1.4.2 <2` | Açık aralık | 1.x | 2.0.0 |
| `*`, `latest` | Her şey | — | Kullanmayın |

`npm install paket` varsayılan olarak `^` ile kaydeder. `0.x` sürümler "henüz kararlı değil" demektir; bu yüzden `^` orada daha temkinli davranır. Aralıklar ön sürümleri (`2.0.0-beta.1`) kendiliğinden kapsamaz.

Semver bir **sözdür**, garanti değil. Bir patch sürümü de bir şeyi kırabilir. Bu yüzden kurulan sürümleri kilitlemek gerekir.

## package-lock.json

`package.json` bir **aralık** söyler, lock dosyası ise o aralıktan **gerçekte** kurulan sürümleri. Lock dosyası bütün ağacı (dolaylı bağımlılıklar dahil) tam sürüm, indirme adresi (`resolved`) ve bütünlük hash'i (`integrity`, sha512) ile kaydeder.

- Uygulamalarda **her zaman commit'leyin.** Yoksa iki geliştirici ve CI aynı `package.json`'dan farklı ağaçlar kurar: "bende çalışıyor" sorunu.
- Kütüphanelerde de commit'leyin (geliştiriciler ve CI tutarlı olsun). Ama `package-lock.json` yayınlanan pakete **girmez**; kullanıcılarınızın kurduğu sürümleri onların kendi lock dosyası belirler.
- Lock dosyasındaki çakışmaları elle çözmeyin: `package.json`'daki çakışmayı çözüp `npm install` çalıştırın, npm lock'u yeniden üretir.

| | `npm install` | `npm ci` |
| --- | --- | --- |
| Lock dosyası | Varsa kullanır; `package.json` ile uyumsuzsa çözümler ve **günceller** | **Zorunlu**; uyumsuzsa hata verip durur |
| `node_modules` | Mevcut olanı günceller | Siler ve sıfırdan kurar |
| Lock'a yazar mı | Evet | Asla |
| Tek paket ekleme | `npm install zod` | Yapamaz |
| Nerede | Geliştirme | CI, Docker imajı, üretim kurulumu |

`npm update` paketleri `package.json`'daki aralıklar içinde yükseltir ve lock'u günceller. `npm outdated` hangi paketlerin geride kaldığını gösterir, `npm ls paket` bir paketin ağaçta nereden geldiğini.

## npm scripts

```json
{
  "scripts": {
    "prebuild": "npm run lint",
    "build": "vite build",
    "postbuild": "node scripts/report-size.js",
    "test": "vitest run",
    "test:watch": "vitest"
  }
}
```

```bash
npm run build                 # sırasıyla prebuild → build → postbuild
npm test                      # test, start gibi birkaç betik "run" olmadan da çalışır
npm run test -- --coverage    # "--" sonrası betiğe geçer: vitest run --coverage
npm run                       # tanımlı betikleri listeler
```

- **`pre<ad>` / `post<ad>`:** aynı adlı betikten önce ve sonra kendiliğinden çalışır. Kullanışlıdır ama gizlidir; açıkça `"build": "npm run lint && vite build"` yazmak çoğu zaman daha okunurdur.
- Betikler çalışırken `node_modules/.bin` PATH'e eklenir. Bu yüzden `"dev": "vite"` yazmak yeter, global kurulum gerekmez.
- Betikler kabukta çalışır: Windows'ta `cmd.exe`. `rm -rf dist` ya da `NODE_ENV=production vite build` orada çalışmaz. Çözüm: Node ile yazılmış küçük betikler ya da `rimraf`, `cross-env` gibi paketler.

**npx** (ya da `npm exec`) bir paketin komutunu çalıştırır: önce yereldeki `node_modules/.bin`'e bakar, yoksa paketi indirip geçici olarak çalıştırır (önce onay ister).

```bash
npx tsc --noEmit                 # projedeki TypeScript sürümüyle
npx create-vite@latest my-app    # kurulu değil: indirir, çalıştırır, projeye eklemez
```

Paket adında yapılacak bir yazım hatası, başka birinin paketini çalıştırmak demektir. Bu yüzden `npx`'e verilen adı dikkatle yazın.

## node_modules nasıl çözümlenir

`/app/src/utils/date.js` içinde `import dayjs from 'dayjs'` yazınca Node (ve paketleyiciler) şu sırayla arar: `/app/src/utils/node_modules`, `/app/src/node_modules`, `/app/node_modules`, `/node_modules`. Paketi bulunca onun `package.json`'ındaki `exports` (yoksa `main`) alanına göre dosyayı seçer.

npm ağacı **düzleştirir** (hoisting): dolaylı bağımlılıklar mümkünse en üste konur. Aynı paketin iki farklı sürümü gerekiyorsa biri üstte, diğeri ona ihtiyaç duyan paketin içinde kalır:

```text
node_modules/
├── express/
├── debug/                 # express'in bağımlılığı, en üste taşındı
└── legacy-lib/
    └── node_modules/
        └── debug/         # farklı major sürüm gerektiği için iç içe
```

Düzleştirmenin yan etkisi **hayalet bağımlılıktır** (phantom dependency): `package.json`'da olmayan `debug`'ı `import` edebilirsiniz, çünkü başka bir paket onu getirmiştir. O paket güncellenip `debug`'ı bırakınca kodunuz kırılır. Kullandığınız her paketi açıkça bağımlılık olarak ekleyin.

**Global ve yerel kurulum:** `npm install -g` paketi makinenin geneline kurar ve komutunu PATH'e ekler. Sorunu: sürüm projeye bağlı değildir, ekip arkadaşınızda ve CI'da farklıdır ya da hiç yoktur. Projeyle ilgili her aracı (TypeScript, ESLint, Vite) yerel `devDependencies` olarak kurup betiklerden ya da `npx` ile çalıştırın. Node sürümünü de sabitleyin (`engines`, `.nvmrc`, `nvm`/`fnm`/`volta`).

## Güvenlik ve tedarik zinciri

Ortalama bir önyüz projesi yüzlerce dolaylı bağımlılık kurar. Her biri kodunuzla aynı yetkiyle çalışır.

```bash
npm audit                     # bilinen açıkları raporlar
npm audit --omit=dev          # yalnızca üretim bağımlılıkları
npm audit fix                 # semver uyumlu yükseltmelerle düzeltir
npm audit fix --force         # major yükseltme yapabilir: kırılabilir, dikkat
npm audit signatures          # kayıt defteri imzalarını ve kaynak kanıtını (provenance) doğrular
```

`npm audit` bilinen açıkları söyler, kötü niyetli paketleri değil. Her bulgu da istismar edilebilir değildir: yalnızca derleme aracında kullanılan bir paketteki ReDoS, üretimdeki bir XSS ile aynı öncelikte değildir.

Bilinen saldırı yolları ve önlemler:

- **Kurulum betikleri.** Bir bağımlılığın `preinstall`/`postinstall` betiği `npm install` sırasında sizin kullanıcı yetkinizle çalışır: ortam değişkenlerini, SSH anahtarlarını, npm token'larını okuyabilir. CI'da `npm ci --ignore-scripts` (ya da `.npmrc`'de `ignore-scripts=true`) düşünün; yerel derleme gerektiren paketler için istisna tanımlayın. pnpm 10 bağımlılıkların kurulum betiklerini varsayılan olarak çalıştırmaz, izin listesi ister.
- **Typosquatting.** Popüler paketlere benzeyen adlar: 2017'deki `crossenv` paketi `cross-env` gibi davranıp ortam değişkenlerini çalıyordu. Kurmadan önce adı, indirme sayısını ve depoyu kontrol edin.
- **Ele geçirilen bakımcı hesapları.** 2018'de `event-stream`'e kötü niyetli bir bağımlılık eklendi; 2025'te `chalk` ve `debug` gibi çok yaygın paketlerin bakımcı hesabı oltalama ile ele geçirildi ve aynı yıl "Shai-Hulud" solucanı çalınan token'larla kendini başka paketlere yaydı. Lock dosyası ve `npm ci`, yeni yayınlanan kötü bir sürümün sessizce kurulmasını engeller.
- **Lock dosyasını commit'lemek** ve CI'da `npm ci` kullanmak: ne kurulacağı kesindir ve `integrity` hash'i indirilen paketin değiştirilmediğini doğrular.
- Az bağımlılık, otomatik güncelleme PR'ları (Dependabot, Renovate), hesaplarda 2FA, kısa ömürlü token'lar.

Dolaylı bir bağımlılıktaki açığı, onu getiren paket güncellenmeden kapatmak için `overrides` kullanılır:

```json
{
  "overrides": {
    "semver": "^7.5.2"
  }
}
```

## Workspaces ve monorepo

Birden çok paketi (ör. web uygulaması, API istemcisi, ortak tipler) tek depoda tutmak için:

```json
{
  "name": "acme",
  "private": true,
  "workspaces": ["apps/*", "packages/*"]
}
```

```bash
npm install                            # bütün çalışma alanlarını kurar; yerel paketler symlink ile bağlanır
npm run build --workspaces --if-present   # betiği olan her çalışma alanında build
npm run test -w apps/web               # yalnızca birinde (ad ya da yol)
npm install zod -w packages/shared     # bir çalışma alanına bağımlılık ekler
```

Tek bir lock dosyası kökte durur. `apps/web`, `packages/shared`'i `"@acme/shared": "*"` diye bağımlılık olarak ekler ve yayınlamadan, doğrudan kaynak üzerinden kullanır. Büyüyen monorepolarda görev sırası ve önbellek için Turborepo ya da Nx eklenir.

## yarn ve pnpm

| | npm | Yarn (2+) | pnpm |
| --- | --- | --- | --- |
| Lock dosyası | `package-lock.json` | `yarn.lock` | `pnpm-lock.yaml` |
| `node_modules` | Düzleştirilmiş | Varsayılan Plug'n'Play: `node_modules` yok, çözümleme haritası | Katı yapı: üstte yalnızca doğrudan bağımlılıklar, `.pnpm` klasörüne sembolik bağ olarak |
| Disk | Her projede ayrı kopya | Sıkıştırılmış paket önbelleği | İçerik adresli tek depo, projelere hard link |
| Hayalet bağımlılık | Mümkün | Engellenir | Engellenir |

Kural: bir projede **tek** paket yöneticisi ve tek lock dosyası. `package.json`'daki `packageManager` alanı (`"pnpm@10.x.y"`) hangisinin kullanılacağını belgeler. pnpm, hız ve disk tasarrufu ile monorepolarda çok yaygınlaştı.

## Paket yayınlamak

```json
{
  "name": "@acme/date-utils",
  "version": "2.1.0",
  "type": "module",
  "exports": {
    ".": {
      "types": "./dist/index.d.ts",
      "import": "./dist/index.js"
    }
  },
  "files": ["dist"]
}
```

```bash
npm pack --dry-run            # pakete girecek dosyaları gösterir
npm version minor             # 2.1.0 → 2.2.0; commit ve git etiketi oluşturur
npm publish --access public   # kapsamlı paketler varsayılan olarak kısıtlıdır (restricted)
```

- **`files`** bir izin listesidir: yalnızca `dist` yayınlanır. `.npmignore` ile dışlamaya göre daha güvenlidir; `.env` gibi dosyalar sızmaz.
- **`exports`** paketin dışarıya açık giriş noktalarını belirler; listelenmeyen iç dosyalar `import` edilemez.
- Yayınlanan bir sürüm numarası bir daha kullanılamaz. Hatalı sürüm geri çekilmek yerine `npm deprecate` ile işaretlenir ve yeni patch yayınlanır.
- Yayını yerel makineden değil CI'dan yapın: npm'in "trusted publishing" (OIDC) desteği uzun ömürlü token gerektirmez ve paketin hangi depodan, hangi derlemeden çıktığını kanıtlayan provenance bilgisini ekler.

## Mülakatta sorulur

- **"`^1.2.3` ile `~1.2.3` farkı?"** `^` major'ı sabitler (1.x), `~` major ve minor'ı (1.2.x). `0.x`'te `^` minor'ı da sabitler.
- **"`npm install` ile `npm ci` farkı?"** `ci` lock dosyasından birebir, temiz kurulum yapar ve lock'a hiç yazmaz; uyumsuzlukta hata verir. CI ve Docker'da `ci`.
- **"Lock dosyasını commit'ler misin?"** Evet. Tekrarlanabilir kurulum ve bütünlük kontrolü için. Kütüphanede de commit'lenir ama yayınlanan pakete girmez.
- **"`peerDependencies` ne işe yarar?"** Eklentinin ya da bileşen kütüphanesinin, ana paketin (React gibi) uygulamadaki tek kopyasını kullanması için.
- **"Dolaylı bir bağımlılıkta kritik açık var. Ne yaparsın?"** `npm ls paket` ile nereden geldiğini bulurum; onu getiren paketi güncellerim, olmazsa `overrides` ile düzeltilmiş sürümü zorlarım; testleri çalıştırırım.
- **"pnpm neden daha hızlı ve güvenli?"** Paketleri tek depoda bir kez tutar ve bağlar; katı `node_modules` yapısı hayalet bağımlılıkları engeller.

## Özet

- `package.json` aralıkları, lock dosyası gerçekte kurulanları tutar. Lock'u commit'le, CI'da `npm ci` kullan.
- `^` major'ı, `~` minor'ı sabitler; semver bir söz, garanti değil.
- Çalışma anı bağımlılıkları `dependencies`'e, araçlar `devDependencies`'e, "kullanıcının kopyası" `peerDependencies`'e.
- Betikler `node_modules/.bin` ile çalışır; araçları global değil yerel kur.
- Bağımlılıklar senin yetkinle çalışır: kurulum betikleri, typosquatting ve ele geçirilmiş hesaplara karşı lock, `npm audit`, az bağımlılık ve dikkatli güncelleme.
