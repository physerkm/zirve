# Zirve

Büyük teknoloji şirketlerinde yazılım mühendisi olmak isteyenler için mülakat hazırlık platformu: konu anlatımları, açıklamalı testler ve tarayıcıda çalışan kodlama pratiği (C#, JavaScript, TypeScript).

## Mimari

```mermaid
flowchart LR
    B[Tarayıcı<br/>React SPA] -->|aynı köken| W[web<br/>nginx / Vite]
    W -->|/api| A[Zirve.Api<br/>ASP.NET Core 10]
    A --> D[(PostgreSQL)]
    A -->|HTTP, iç ağ| R[Zirve.Runner<br/>yalıtılmış kod çalıştırma]
    R --> P1[dotnet alt süreci<br/>Roslyn ile derlenmiş C#]
    R --> P2[node alt süreci<br/>JS / TS]
    R --> P3[dart alt süreci<br/>Dart alıştırmaları]
```

| Parça | Teknoloji | Sorumluluk |
| --- | --- | --- |
| `web/` | React 19, TypeScript, Vite, Tailwind CSS 4, TanStack Query, React Router, Monaco | Arayüz |
| `src/Zirve.Api` | ASP.NET Core 10 Minimal API, EF Core, ASP.NET Core Identity | Kimlik, katalog, testler, problemler, ilerleme, arama |
| `src/Zirve.Runner` | ASP.NET Core 10, Roslyn, Node.js, Dart SDK | Kullanıcı kodunu derler, ayrı süreçte sınırlarla çalıştırır, sonucu değerlendirir |
| `src/Zirve.Shared` | .NET sınıf kitaplığı | API ile Runner arasındaki sözleşmeler, problem imzası, başlangıç kodu üreteci |
| `content/` | Markdown + YAML | Dersler, testler, problemler (kod olarak içerik) |
| PostgreSQL | 18 | Kalıcı veri, Türkçe kök bulmalı tam metin arama |

### Öne çıkan tasarım kararları

- **Kod olarak içerik.** Dersler, testler ve problemler `content/` altında düz dosyalardır; API açılışta doğrular ve veritabanına eşitler. İçerik sürümlenir, gözden geçirilir ve testlerle doğrulanır.
- **Her çözüm test edilir.** Her problemin referans çözümü (C# ve TypeScript), test paketinde gerçek koşucuyla problemin bütün testlerinden geçirilir. Hatalı test verisi ya da bozuk çözüm ana dala giremez.
- **Yalıtılmış kod çalıştırma.** Kullanıcı kodu API sürecinde değil, ayrı bir serviste, her çalıştırma için ayrı bir alt süreçte, süre/bellek/çıktı sınırlarıyla çalışır. Ayrıntılar: [Güvenlik](#güvenlik).
- **Çerez tabanlı oturum.** `HttpOnly`, `SameSite=Strict` çerez ve ek olarak CSRF belirteci. Tarayıcıda JavaScript'in okuyabildiği bir erişim belirteci (token) yoktur.
- **Tek köken.** SPA ve API aynı adresten sunulur (geliştirmede Vite vekili, üretimde nginx); CORS gerekmez.
- **İki dil.** Site Türkçe (varsayılan) ve İngilizcedir. Dil, sağ üstteki düğmeyle seçilir ve tarayıcıda saklanır; ilk ziyarette tarayıcının dili Türkçe değilse İngilizce açılır. İstemci dili `Accept-Language` başlığıyla bildirir; API içeriği, arama sonuçlarını ve hata iletilerini o dilde döndürür. Ayrıntılar: [İki dilli içerik](#iki-dilli-içerik).

## Hızlı başlangıç (yerel geliştirme)

Gerekenler: [.NET 10 SDK](https://dotnet.microsoft.com/download) ve [Node.js 22.12+](https://nodejs.org). Dart alıştırmalarını yerelde çalıştırmak için [Dart SDK](https://dart.dev/get-dart) da gerekir (`winget install Google.DartSDK`, `brew install dart`); yoksa yalnızca o alıştırmalar çalışmaz ve ilgili testler atlanır. Docker ya da ayrı bir PostgreSQL kurulumu **gerekmez**: geliştirme veritabanı npm üzerinden gelen PostgreSQL ikilileriyle çalışır.

```bash
npm run setup   # bağımlılıkları kurar (kök, web, Runner'ın Node paketi, dotnet-ef)
npm run dev     # veritabanı + Runner + API + web
```

- Site: <http://localhost:5173>
- API belgeleri (yalnızca geliştirmede): <http://localhost:5080/scalar>

İlk açılışta veritabanı şeması oluşturulur ve `content/` klasörü eşitlenir. Veriler `.pgdata/` klasöründe saklanır; sıfırlamak için sunucuyu durdurup klasörü silin.

| Komut | Ne yapar |
| --- | --- |
| `npm run dev` | Bütün yığını başlatır; `Ctrl+C` hepsini durdurur |
| `npm run db` | Yalnızca geliştirme veritabanını başlatır (`npm run db -- stop` durdurur) |
| `npm test` | Backend ve frontend testlerini çalıştırır (veritabanı açık olmalı) |
| `dotnet test --project tests/Zirve.Tests` | Backend testleri |
| `npm --prefix web run lint` / `typecheck` / `test` / `build` | Frontend denetimleri |
| `dotnet ef migrations add <Ad> --project src/Zirve.Api --output-dir Data/Migrations` | Yeni EF Core migration'ı |

## İçerik eklemek

İçerik `content/` altındadır. Değişiklikler API yeniden başlatıldığında eşitlenir; hatalı içerik API'nin açılmasını engeller ve bütün hatalar birlikte listelenir.

```text
content/
  tracks.yaml                        yollar ve bölümler (sıra = dosyadaki sıra)
  lessons/{yol}/{bölüm}/NN-slug.md    ders: YAML ön bilgi + Markdown
  quizzes/{yol}/NN-slug.yaml          test
  exercises/{yol}/{bölüm}/NN-slug.yaml derse bağlı alıştırmalar (dersle aynı ad)
  problems/NNN-slug.md                problem: ön bilgi + tanım + İpuçları + Çözüm + Testler
```

Dersi henüz yazılmamış bölümler ve yollar sitede yayımlanmaz; `tracks.yaml` planlanan müfredatı güvenle listeleyebilir.

**Ders** (`lessons/csharp/temeller/01-deger-ve-referans-tipleri.md`):

```markdown
---
title: Değer ve Referans Tipleri
summary: Tek cümlelik özet.
level: beginner        # beginner | intermediate | advanced
problems: [iki-sayinin-toplami, anagram-kontrolu]   # isteğe bağlı
---
Markdown içerik. ```mermaid kod blokları diyagram olarak çizilir.
```

`problems`, dersin sonundaki **"Bu dersle pratik yapın"** listesidir. Problemler slug'larıyla, gösterilecek sırayla yazılır. Kolaydan zora sıralayın ve en fazla 5 problem koyun. Problem sayfası da ters yönde, onu öneren dersi "Konuyu anlatan ders" olarak gösterir. Yükleyici, listedeki her problemin var olduğunu ve tekrar etmediğini denetler.

Algoritma derslerinin listeleri, `node scripts/suggest-lesson-problems.mjs` ile problemlerin etiketlerinden önerilir ve elle gözden geçirilir. Betik dosyalara yazmaz. Her dersin önerisini dersteki listeyle karşılaştırır, farklı olanları gösterir. Yeni problem eklendiğinde çalıştırın. Kuralları betiğin başında açıklanmıştır:
- Bir problem, gerektirdiği en ileri derste önerilir.
- Anlatılmayan bir teknik isteyen problem önerilmez.
- Dersin her alt konusu temsil edilir.

**Test** (`quizzes/csharp/01-temeller.yaml`):

```yaml
title: C# Temelleri
description: Kısa açıklama.
level: beginner
timeLimitMinutes: 15
questions:
  - q: Soru metni (Markdown; kod bloğu için `q: |` kullanın)
    options: ["A", "B", "C", "D"]
    answer: 2              # 1 tabanlı; birden fazla doğru için [1, 3]
    difficulty: easy
    why: Neden doğru olduğunun açıklaması.
```

**Alıştırma** (`exercises/javascript/temeller/01-kapsam-closure-ve-this.yaml`): dersin bir `## ` bölümüne bağlanır. Alıştırması olan ders, alıştırma başına bir adıma bölünür (`?adim=2`): her adımda dersin o alıştırmaya kadar gelen bölümleri solda, alıştırma sağda durur; dar ekranda alıştırma metnin altına gelir. Son alıştırmadan sonraki bölümler son adımda gösterilir. Diller: `javascript` ve `typescript` (ağ erişimi kapalı bir Web Worker'da), `html` (betiksiz bir önizleme çerçevesinde) ve `sql` (WebAssembly'ye derlenmiş PostgreSQL, [PGlite](https://pglite.dev), ayrı bir Worker'da) tarayıcıda çalışır; giriş ve sunucu gerektirmez, okuma sürümünde de çalışır. `csharp` ve `dart` alıştırmaları sunucuda, Runner'da çalışır: giriş gerektirir, okuma sürümünde yalnızca okunur.

```yaml
exercises:
  - section: Closure                 # dersteki "## Closure" başlığı
    title: Sayaç fabrikası
    language: javascript             # varsayılan; typescript'te "Tip hatası yok" denetimi kendiliğinden eklenir
    instructions: |                  # Markdown
      `createCounter` fonksiyonunu yaz...
    starter: |                       # başlangıç kodu; en az bir denetimde kalmalı
      function createCounter(start = 0) {}
    solution: |                      # örnek çözüm; bütün denetimlerden geçmeli
      ...
    setup: |                         # isteğe bağlı, görünmeyen hazırlık kodu (ör. sahte fetch)
      ...
    checks:                          # her denetimde test, output ya da pattern'dan yalnızca biri
      - name: increment yeni değeri döndürüyor
        test: createCounter().increment() === 1     # kullanıcının kapsamında çalışan JS ifadesi (await kullanılabilir)
      - name: Çıktı doğru
        output: '[ 0, 1, 2 ]'                       # konsol çıktısı (Node.js biçiminde)
      - name: var kullanılmıyor
        pattern: '^(?![\s\S]*\bvar\b)'              # kodda aranan düzenli ifade
    hints: [İlk ipucu, İkinci ipucu]
```

Kod katı kipte (`'use strict'`) çalışır ve bekleyen zamanlayıcılar bitene kadar beklenir; denetimler ondan sonra çalışır. Kodu ve denetimleri içeren ifadeler YAML'da `: ` içeriyorsa tırnak ya da `|-` bloğu kullanın. `npm --prefix web test`, her çözümün bütün denetimlerden geçtiğini ve her başlangıç kodunun en az birinde kaldığını doğrular.

Yararlı kalıplar:

- **Asenkron denetim:** `test` ifadesi `await` kullanabilir (`await (async () => { ... })()`); zamanlamayı denetim kendisi yönetir (ör. elle çözülen Promise'ler).
- **Verimlilik:** süre ölçmek makineye bağlıdır. Bunun yerine `setup`'taki bir yardımcı okumaları sayar (ör. `Proxy` ile sarılmış dizi ya da sayaçlı ağaç düğümleri) ve denetim üst sınırı karşılaştırır (`exercises/algoritmalar/`).
- **Tip düzeyi:** TypeScript alıştırmalarında arayüz "Tip hatası yok" denetimini kendiliğinden ekler. Kodun sonundaki `Expect<Equal<A, B>>` satırları ve `@ts-expect-error` yönergeleri bu yüzden derleyiciye sınatılır; kullanıcının onları silmemesi için bir `pattern` denetimi eklenir (`exercises/typescript/ileri/`).
- **Hazır sınıflar:** `ListNode` ve `TreeNode` editörde tip olarak tanıtılır (`web/src/lib/sandboxGlobals.ts`) ama çalışma zamanında yoktur; gerekiyorsa `setup`'ta tanımlanır, kullanıcı kodunda tanımlanmaz.

Dile göre kullanılabilen denetimler:

| Dil | Denetimler |
| --- | --- |
| `javascript`, `typescript` | `test`, `output`, `pattern` |
| `html` | `test`: önizlemedeki sayfa üzerinde çalışan JS ifadesi; `pattern` |
| `sql` | `test`: ilk değeri `true` olması gereken sorgu; `result`: son sorgunun sonucu örnek çözümünkiyle aynı mı (`ordered` ya da `unordered`); `fails`: hata vermesi gereken komut (ör. kısıtı çiğneyen `INSERT`); `pattern` (büyük/küçük harfe duyarsız) |
| `csharp` | `test`: `bool` döndüren C# ifadesi (`await` kullanılabilir); `output`: konsol çıktısı; `pattern` |
| `dart` | `test`: `bool` döndüren Dart ifadesi (`await` kullanılabilir); `output`: konsol çıktısı; `pattern` |

**C# alıştırmaları** (`exercises/csharp/`): kullanıcının kodu üst düzey deyimler (top-level statements) olarak derlenir; denetimler son deyimden hemen sonra kodun içine eklenir, bu yüzden yerel değişkenleri, yerel fonksiyonları ve tipleri görür. Her denetim ayrı ayrı, 2 saniye sınırla çalışır; derlenemeyen bir denetim yalnızca kendisini düşürür. Satır numaraları kullanıcının koduna göre korunur. Denetimler istemciden değil içerikten gelir (`POST /api/tracks/{yol}/lessons/{ders}/exercises/{sıra}/run`). `setup`, kullanıcının koduyla birlikte ayrı bir dosya olarak derlenen görünmeyen tipler içindir (ör. sahte bir servis). Yasaklı API kısıtları kullanıcının koduna uygulanır, denetimlere uygulanmaz. Çözümler ve başlangıç kodları .NET testlerinde gerçek Runner'la doğrulanır (`tests/Zirve.Tests/Content/ServerExerciseContentTests.cs`).

**Dart alıştırmaları** (`exercises/flutter/`): kullanıcının kodu bir Dart kitaplığıdır; `main` varsa önce o çalışır (`print` çıktısı `output` denetimine gider), ardından denetimler. Denetimler ve `setup` aynı kitaplığa eklendiği için kodun bütün üst düzey adlarını, `_` ile başlayan özel adlar dahil, görür. Kod önce `dart compile kernel` ile derlenir, sonra ayrı bir `dart` sürecinde süre, bellek ve çıktı sınırlarıyla çalışır; denetim başına 2 saniye sınır, derlenemeyen denetimin yalnızca kendisini düşürmesi ve satır numaraları C# ile aynıdır. Yalnızca `dart:core`, `dart:async`, `dart:collection`, `dart:convert`, `dart:math` ve `dart:typed_data` içe aktarılabilir; `dart:io`, `dart:isolate`, `dart:ffi`, `package:` içe aktarmaları, `export`, `part` ve `external` reddedilir (`src/Zirve.Runner/Dart/DartSourceGuard.cs`). Flutter paketleri sunucuda yoktur: Flutter derslerinin alıştırmaları widget ağacı yerine düz Dart mantığıyla (model, durum, düzen hesabı) yazılır.

**Sorular** (kodsuz dersler için; ör. `exercises/sistem-tasarimi/temeller/02-olcekleme-temelleri.yaml`): `type: choice` olan bir adım, kod yerine tek doğru cevaplı bir soru gösterir. Doğru şık işaretlenince adım çözülmüş sayılır; "Cevabı göster" adımı çözmeden cevabı ve açıklamayı açar. Tamamen tarayıcıda çalışır.

```yaml
exercises:
  - section: Erişilebilirlik bütçesi   # dersteki "## " başlığı
    type: choice
    title: İki bağımsız kopya
    question: |                        # Markdown
      ...
    options: [...]                     # 2–6 şık
    answer: 4                          # doğru şık, 1'den başlar
    why: |                             # cevaptan sonra gösterilen açıklama
      ...
```

**HTML/CSS alıştırmaları** (`exercises/web-temelleri/html-css/`): kullanıcının yazdığı belge, yazdıkça güncellenen bir önizlemede gösterilir (`web/public/exercise-frame/`). Önizlemede betik çalışmaz, form gönderilmez ve sayfanın güvenlik politikası dışarıya her türlü isteği engeller. `test` ifadeleri şu yardımcıları kullanabilir: `$` / `$$` (querySelector / querySelectorAll), `style(seçici ya da öğe, 'özellik')` (hesaplanmış stil), `rect(...)` (getBoundingClientRect), `text(...)`, `await viewport(genişlik)` (önizlemenin genişliğini değiştirir; media query denetimleri için, denetimden sonra geri alınır), `doc`, `win`. Örnek: `test: style('.hero', 'display') === 'flex'`. `setup` kullanılmaz. Bu alıştırmalar testlerde başsız Chrome ya da Edge ile doğrulanır (`web/tests/exercises.html.test.ts`; tarayıcı yolu `CHROME_PATH` ile verilebilir, bulunamazsa yerelde atlanır).

**SQL alıştırmaları** (`exercises/veritabanlari/`): `setup` tabloları kurup veriyi ekler; her çalıştırma temiz bir veritabanında yapılır. Kullanıcının bütün komutları sırayla çalışır, son tabloyu döndüren sorgunun sonucu gösterilir. `result` denetimi örnek çözümü ayrı bir veritabanında çalıştırıp sonuçları karşılaştırır; `fails` denetimleri en son, her biri geri alınan bir transaction içinde çalışır. Aynı hazırlığı paylaşan alıştırmalar için YAML çapası kullanılabilir (`setup: &setup |` ve sonrakilerde `setup: *setup`).

**Problem** (`problems/001-iki-sayinin-toplami.md`): ön bilgide imza (`function`, `params`, `returns`) ve karşılaştırma kipi (`exact`, `unordered`, `unordered-nested`, `topological-order`) tanımlanır; başlangıç kodları her dil için bu imzadan üretilir. Gövdede `## İpuçları`, `## Çözüm` (içinde ` ```csharp solution ` ve ` ```typescript solution ` blokları) ve `## Testler` (JSON) bölümleri bulunur. Sınıf tasarımı problemleri için `kind: class` kullanılır; örnek: `problems/014-min-yigin.md`. Birden fazla doğru cevabı olan sıralama problemlerinde `topological-order` sonucu beklenen diziyle değil girdiyle doğrular: `(int n, int[][] kenarlar) -> int[]` imzasında, `[a, b]` kenarı `b`'nin `a`'dan önce gelmesi gerektiğini söyler; sonuç `0..n-1`'in her birini bir kez içerip bütün kenarlara uyarsa kabul edilir, beklenen değer boş diziyse (döngü) sonuç da boş olmalıdır. Örnek: `problems/098-ders-programi-ii.md`.

Desteklenen tipler: `int`, `long`, `double`, `bool`, `string`, `char`, `T[]`, `List<T>`, `ListNode`, `TreeNode`.

**Adım adım anlatım** (isteğe bağlı): bir problemin çözümünü satır satır izleten etkileşimli, kendi başına duran statik sayfa. `web/public/walkthroughs/{problem-slug}/` altına `index.html` ve `walkthrough.js` olarak konur (satır içi betik kullanılmaz; içerik güvenlik politikası `script-src 'self'` kalır) ve slug `web/src/lib/walkthroughs.ts` listesine eklenir. Problem sayfasında çözüm "Cevabı göster" düğmesinin arkasındadır; anlatımı olan problemlerde cevap açılınca "Adım adım göster" düğmesi `/problems/{slug}/adim-adim` sayfasına götürür.

## İki dilli içerik

Türkçe içerik asıldır; İngilizce çeviriler `content/en/` altında, Türkçe dosyalarla **aynı yollarda** durur ve yalnızca metin taşır. Sıra, düzey, süre, doğru şıklar, problem imzası ve testler her zaman Türkçe dosyadan gelir; böylece ikisi birbirinden kopamaz.

```text
content/en/
  tracks.yaml                        yolların ve bölümlerin İngilizce başlık ve açıklamaları (slug ile eşleşir)
  lessons/{yol}/{bölüm}/NN-slug.md    ön bilgide yalnızca title ve summary + Markdown
  quizzes/{yol}/NN-slug.yaml          title, description, questions: [{ q, options, why }] (sıra ve şık sayısı aynı)
  exercises/{yol}/{bölüm}/NN-slug.yaml exercises: [{ title, instructions, checks: [ad], hints, starter?, solution? }]
                                       ya da sorular için [{ title, question, options, why }] (sıra ve şık sayısı aynı)
  problems/NNN-slug.md                ön bilgide yalnızca title + tanım + "## Hints" + "## Solution" (Testler yok)
```

- Alıştırma çevirisinde kod verilmezse Türkçe kod kullanılır; verilirse (yorum ve metinleri çevrilmiş) o kod da aynı denetimlerle sınanır. Alıştırması olan bir dersin İngilizcesinde `## ` başlık sayısı Türkçesiyle aynı olmalıdır.

- Problem çevirisindeki ` ```csharp solution ` ve ` ```typescript solution ` bloklarında yalnızca yorumlar çevrilir; testler kodun yorumlar dışında Türkçe çözümle aynı kaldığını doğrular.
- Karşılığı olmayan ya da yapısı tutmayan (soru/şık/ipucu sayısı farklı) bir çeviri dosyası içerik hatasıdır. Çevirisi olmayan içerik İngilizce sitede Türkçe görünür; ancak test paketi her içeriğin çevrilmiş olmasını bekler, bu yüzden yeni bir ders, test ya da problem eklerken İngilizcesini de ekleyin.
- Adım adım anlatımların İngilizce kopyası `web/public/walkthroughs/{slug}/en/` altındadır (`index.html` + `walkthrough.js`, `<html lang="en">`).
- Arayüz metinleri her bileşenin yanında `defineMessages({ tr, en })` ile tanımlanır (`web/src/i18n/`); İngilizce sözlük Türkçeyle aynı biçimde olmazsa TypeScript derlemesi hata verir.
- Kod çalıştırma servisinin iletileri (süre sınırı, derleme ve test koşucusu hataları) de isteğin dilindedir.

## Testler

- **Runner testleri:** gerçek derleyici ve gerçek alt süreçlerle üç dilde çalıştırma, derleme/çalışma zamanı hataları, zaman aşımı, yasaklı API'ler, sandbox kaçış denemeleri; C# ve Dart alıştırma kipinde denetimlerin kullanıcı koduna eklenmesi, satır numaraları, denetim başına hata/zaman aşımı ve Dart'ın içe aktarma kısıtları.
- **İçerik doğrulama:** bütün içerik yüklenir; her referans çözüm bütün testlerden geçirilir. C# alıştırmalarının çözümleri bütün denetimlerden geçer, başlangıç kodları derlenir ama en az bir denetimde kalır. Her içeriğin İngilizce çevirisi vardır ve çevrilen çözümler kodda Türkçeyle aynıdır.
- **API entegrasyon testleri:** uygulama bellekte, gerçek PostgreSQL'e karşı ayağa kalkar (her test sınıfı için tek kullanımlık veritabanı). Sunucu adresi `ZIRVE_TEST_DB` ortam değişkeniyle verilir; yoksa yerel geliştirme veritabanı kullanılır, ona da ulaşılamazsa bu testler atlanır.
- **Frontend:** Vitest ile API istemcisi (CSRF akışı) ve yardımcılar; alıştırma çalıştırıcıları ve tarayıcıda çalışan bütün alıştırmaların çözüm/başlangıç kodu denetimi (`web/tests/exercises.content.test.ts`, HTML için gerçek tarayıcıyla `web/tests/exercises.html.test.ts`).
- **Tam yığın:** `docker-compose.yml` üretimdeki görüntülerle kurulur ve `http://localhost:8080` adresinden yoklanır (`tests/stack/stack-smoke.mjs`): nginx'in güvenlik başlıkları ve SPA yönlendirmesi, migration'lar ve içerik eşitlemesi, Türkçe arama, CSRF reddi, çerezle kayıt/oturum, girişsiz kod çalıştırmanın 401 alması ve API üzerinden Runner'da çalışan C# ve Dart alıştırmaları (örnek çözüm geçer, başlangıç kodu kalır).

CI (`.github/workflows/ci.yml`) bunların hepsini her itme ve PR'da çalıştırır.

## Okuma sürümü (zirve.web.app)

Zirve'nin sunucusuz, salt okunur bir sürümü Firebase Hosting'de yayımlanır: <https://zirve.web.app>. Dersler, problemler (tanım, ipuçları, çözüm, adım adım anlatımlar) ve testler iki dilde okunabilir; testler tarayıcıda puanlanır. Problem çözümleri (C#, JavaScript, TypeScript), C# ders alıştırmaları ve deneme alanı da tarayıcıda çalışır (aşağıya bakın). Hesap, ilerleme kaydı ve gönderim geçmişi yalnızca tam sürümdedir.

### Problemlerin tarayıcıda değerlendirilmesi

Sunucu olmadığında (okuma sürümü) ya da kullanıcı giriş yapmamışken, çözümler sunucuya gönderilmez; kod kullanıcının kendi tarayıcısında, bir Web Worker'da çalışır. Giriş yapan kullanıcının kodu yine Runner'da çalışır ve gönderimi kaydedilir.

- **JavaScript ve TypeScript:** `web/src/lib/problems/` altındaki koşucu, her çalıştırma için yeni bir worker açar.
- **C#:** Sunucuyla aynı derleyici ve aynı test koşucusu .NET WebAssembly worker'ında çalışır; ayrıntılar `src/Zirve.BrowserRunner/README.md`'de.

- `harness.ts`, Runner'daki `harness.mjs`'in test kipinin karşılığıdır (bağlı liste/ağaç dönüşümü, sınıf problemleri); `compare.ts` ve `judge.ts`, `ResultComparer.cs` ile `ProblemJudge.cs`'in kurallarını uygular. Sonuç API'nin `JudgeResponse` biçimindedir; sonuç paneli iki kaynağı ayırt etmez.
- Süre sınırı worker'ı çalıştıran tarafta uygulanır: her test biter bitmez bildirilir, bir test süreyi aşarsa worker sonlandırılır.
- "Gönder" bütün testleri `GET /api/problems/{slug}/tests` ile alır; okuma sürümünde bunlar da dışa aktarılır. Referans çözümler zaten herkese açık olduğu için gizli testleri açmak bir şey kaybettirmez.
- Worker kodu `new Function` ile çalıştırdığından `judge.worker-*.js` dosyasına, alıştırma worker'ı gibi, yalnızca kendisine özel `'unsafe-eval'` tanınır (`firebase.json`, `deploy/nginx.conf`).
- `web/tests/problem-judge-parity.test.ts`, her problemin TypeScript referans çözümünü bu koşucudan bütün testlerle geçirir: tarayıcıdaki ve sunucudaki değerlendirme ayrışırsa test düşer.

Nasıl üretilir:

1. API bir veritabanıyla çalıştırılır ve `scripts/export-static.mjs` yanıtlarını iki dilde `web/dist/data/{tr,en}/…json` dosyalarına döker. Böylece içerik ayrıştırma mantığı ikinci kez yazılmaz ve okuma sürümü tam sürümle birebir aynı veriyi gösterir.
2. Ön yüz `VITE_STATIC_SITE=true` ile derlenir: istekler bu dosyalardan karşılanır (`web/src/lib/staticSite.ts`), giriş ve kod çalıştırma gizlenir.
3. `firebase.json` tek sayfalık uygulama yönlendirmesini, nginx'tekiyle aynı güvenlik başlıklarını ve önbellek kurallarını tanımlar.

`main`'e her birleştirmede GitHub Actions (`.github/workflows/deploy-okuma.yml`) bunların hepsini yapar ve siteyi yayımlar; PR'larda yalnızca derler. Google'a giriş anahtarsızdır (Workload Identity Federation): Google tarafı yalnızca bu deponun `main` dalından gelen çalıştırmaları kabul eder, kullanılan hizmet hesabının yalnızca Firebase Hosting yetkisi vardır ve depoda saklanan bir anahtar yoktur. Elle yayımlamak için:

```bash
npm run db -- start
RateLimiting__GlobalPerMinute=100000 dotnet run --project src/Zirve.Api --launch-profile http   # ayrı bir terminalde
VITE_STATIC_SITE=true npm --prefix web run build
node scripts/export-static.mjs http://localhost:5080 web/dist/data https://zirve.web.app
npx firebase-tools deploy --only hosting:zirve
```

## Docker ile çalıştırma

```bash
cp .env.example .env    # parolaları ve Runner anahtarını değiştirin
docker compose up --build
```

Site <http://localhost:8080> adresinde açılır. Üretimde nginx'in önüne TLS sonlandıran bir yük dengeleyici ya da ters vekil koyun ve `REQUIRE_SECURE_COOKIES=true` bırakın.

Bu yığın CI'da her itme ve PR'da bu dosyayla kurulur ve dışarıdan yoklanır (`tests/stack/stack-smoke.mjs`). Yerelde http üzerinden denerken tarayıcınız Secure çerezleri reddediyorsa `.env` içinde `REQUIRE_SECURE_COOKIES=false` yapın; CI da yığını bu ayarla, TLS'siz yoklar.

## Güvenlik

Kullanıcıdan gelen kodu çalıştırmak bu sistemin en riskli işidir. Savunma katmanları:

1. **Ayrı servis, ayrı ağ.** Runner, API'den ayrı bir kapsayıcıdır ve `internal` bir Docker ağındadır: internete ve veritabanına ulaşamaz. API ile arasında paylaşılan bir anahtar vardır.
2. **Kapsayıcı kısıtları.** Salt-okunur dosya sistemi, `no-new-privileges`, süreç/bellek/işlemci sınırları. Runner süreci yalnızca beş Linux yetkisine (SETUID, SETGID, KILL, CHOWN, DAC_OVERRIDE) sahiptir; bunlar 3. maddedeki yalıtım içindir.
3. **Çalıştırma başına alt süreç ve kullanıcı.** Her istek kendi sürecinde, temizlenmiş ortam değişkenleriyle, süre ve çıktı sınırıyla çalışır; sınır aşılırsa süreç ağacı öldürülür. Kapsayıcıda (`Runner:Isolation`) her eşzamanlı yuvanın kendi Linux kullanıcısı vardır: çocuk süreç `setpriv` ile hiçbir yetkisi olmayan bu kullanıcıya geçer, veri belleği `RLIMIT_DATA` ile sınırlanır (V8 yığınının dışındaki ArrayBuffer'lar dahil) ve çalışma klasörü yalnızca ona açıktır. Böylece dil düzeyindeki kısıtları aşan bir kod bile Runner'ın ortamını (API anahtarı), başka kullanıcıların kodunu ve süreçlerini göremez. Çalıştırma bitince o kullanıcının arkada kalan bütün süreçleri öldürülür.
4. **Dil düzeyinde kısıtlar (derinlemesine savunma).** C# kodu yalnızca izin verilen derlemelere başvurabilir; dosya, ağ, yansıma ve süreç API'leri derleme aşamasında reddedilir. JavaScript ayrı bir V8 bağlamında, `eval` kapalı ve Node izin modeliyle (`--permission`) çalışır. Dart kodu yalnızca dosya, ağ, süreç ve yerel kod erişimi olmayan `dart:` kitaplıklarını içe aktarabilir.
5. **API tarafı.** Sunucuda kod çalıştırma oturum açmış kullanıcılara özeldir ve kullanıcı başına hız sınırı uygulanır. Giriş yapmamış kullanıcının JavaScript/TypeScript kodu sunucuya hiç gelmez, kendi tarayıcısında çalışır ([Problemlerin tarayıcıda değerlendirilmesi](#problemlerin-tarayıcıda-değerlendirilmesi)).

4. madde tek başına bir güvenlik sınırı **değildir**; asıl sınır 1–3. maddelerdir. Yerel geliştirmede (`npm run dev`) Runner kapsayıcısız, sizin kullanıcınızla ve çalıştırma başına yalıtım olmadan çalışır: yalnızca güvendiğiniz kodu çalıştırın. Yalıtımın kendisi CI'da gerçek Runner kapsayıcısında sınanır (kullanıcı değişimi, bellek sınırı, çalıştırmalar arası erişim). Çalıştırmalar aynı iç ağı paylaşır; internete açık bir kurulumda daha güçlü yalıtım için gVisor ya da Firecracker gibi bir çalışma zamanı değerlendirin.

Diğer önlemler: parolalar ASP.NET Core Identity ile özetlenir (PBKDF2), başarısız girişlerde hesap kilitlenir, giriş/kayıt uç noktaları IP başına sınırlandırılır, hata yanıtları iç ayrıntı sızdırmaz, API yanıtları önbelleğe alınmaz, nginx katı bir Content-Security-Policy gönderir.

## Yapılandırma

Ayarlar `appsettings.json` içindedir ve ortam değişkenleriyle (`Bölüm__Anahtar`) ezilebilir. Gizli değerleri depoya koymayın.

| Ayar | Servis | Açıklama |
| --- | --- | --- |
| `ConnectionStrings__Default` | API | PostgreSQL bağlantı dizesi (zorunlu) |
| `Database__ApplyMigrationsOnStartup` | API | Açılışta migration uygular (geliştirmede açık) |
| `Runner__BaseUrl`, `Runner__ApiKey` | API | Runner adresi ve paylaşılan anahtar |
| `Auth__RequireSecureCookies` | API | Çerezlerde `Secure` bayrağı (üretimde `true`) |
| `DataProtection__KeysPath` | API | Oturum çerezlerini şifreleyen anahtarların kalıcı klasörü |
| `ForwardedHeaders__Enabled` | API | Ters vekil arkasında `X-Forwarded-*` başlıklarına güven |
| `RateLimiting__*` | API | Genel, giriş ve kod çalıştırma hız sınırları |
| `Runner__ApiKey` | Runner | İsteklerde beklenen anahtar |
| `Runner__TestsTimeoutSeconds`, `Runner__MemoryLimitMb`, … | Runner | Çalıştırma sınırları (`RunnerOptions.cs`) |

## Proje yapısı

```text
content/            dersler, testler, problemler
deploy/             nginx yapılandırması
scripts/            geliştirme betikleri (dev.mjs, dev-db.mjs)
src/Zirve.Api/      API: Features/ (dikey dilimler), Data/, Content/, Infrastructure/
src/Zirve.Runner/   kod çalıştırma servisi: CSharp/, Node/, Dart/, Execution/
src/Zirve.Shared/   ortak sözleşmeler
tests/Zirve.Tests/  Runner, içerik ve API testleri
web/                React uygulaması: src/pages, src/components, src/lib
```
