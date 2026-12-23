# Tarayıcıdaki C# çalıştırıcısı

Okuma sürümünde (zirve.web.app) ve giriş yapmamış kullanıcıda C# ders alıştırmaları sunucusuz, tarayıcıda çalışır. Tarayıcı, sunucuyla **aynı derleyiciyi** (`src/Zirve.CSharp`) .NET'in WebAssembly çalışma zamanında, bir Web Worker içinde çalıştırır. Sitedeki 129 C# alıştırmasının 128'i tarayıcıda sunucuyla aynı sonucu verir. Kalan biri bellek ayırmayı ölçtüğü için `serverOnly: true` ile işaretlidir ve yalnızca sunucuda çalışır. Bunun bedeli ilk ziyarette yaklaşık 7,4 MB indirme ve birkaç saniyelik hazırlıktır.

Deneme alanındaki C# kodu da aynı yerlerde bu çalıştırıcıyla, sunucudaki betik kipinde (üst düzey ifadeler, hazır `using`'ler) çalışır (`web/src/lib/playground/`). Giriş yapan kullanıcı tam sürümde sunucuyu kullanmaya devam eder. C# problem çözümleri bu çalıştırıcıyı henüz kullanmıyor.

## Nasıl çalışıyor?

```
ExercisePanel ──▶ csharpRunner.ts ──postMessage──▶ csharp.worker.ts ──JSExport──▶ Program.cs ──▶ Zirve.CSharp.CSharpCompiler
                  csharp.ts (değerlendirme)   ▲ süre aşılırsa worker sonlandırılır        (sunucuyla aynı derleyici)
```

- **Derleme:** `scripts/build-csharp-runner.mjs` projeyi yayımlar ve `_framework` klasörünü `web/public/csharp/` altına kopyalar (git'e girmez). Okuma sürümü iş akışı ve `web/Dockerfile` bunu web derlemesinden önce yapar.
- **İstemci (`web/src/lib/exercises/`):**
  - `csharp.worker.ts`: Çalışma zamanını `/csharp/_framework/dotnet.js`'ten yükler.
  - `csharpRunner.ts`: Worker'ı yönetir. Paket yalnızca C# alıştırması olan bir panel açılınca iner ve hemen ısınır.
  - `csharp.ts`: `output` ve `pattern` denetimlerini sunucudaki `ExerciseJudge` ile aynı kurallarla değerlendirir.
- **Güvenlik politikası:** Worker'a yalnızca `'wasm-unsafe-eval'` ve kendi kökenine `connect-src` tanınır (`firebase.json`, `deploy/nginx.conf`). Sitenin geneli değişmez.

### Ortak derleyici (`src/Zirve.CSharp`)

- **Ortak olan:** Derleme kuralları, alıştırma denetimlerinin koda eklenmesi, hata satırlarının eşlenmesi ve API kısıtlama denetimi. Sunucu ve tarayıcı aynı kodu aynı kurallarla derliyor.
- **Ortama özgü olan:** Başvuru derlemeleri ve test koşucusu oluşturucuya verilir.
  - **Sunucu:** Çalışma zamanının kendi derlemelerini ve stdin/stdout ile haberleşen süreç koşucusunu verir (`RunnerCSharpCompiler`).
  - **Tarayıcı:** SDK'nın referans derlemelerini ve sonuçları bellekte bırakan koşucuyu (`Harness/ExerciseHarness.cs`) verir.

### Tarayıcı çalıştırıcısı (`Program.cs`)

- **`Compile` / `CompileExercise`:** Kodu ortak derleyiciyle, API kısıtlamaları açık olarak derler.
- **`RunAsync`:** Derlenen kodu ayrı ve toplanabilir bir `AssemblyLoadContext` içinde çalıştırır. Konsol çıktısını 64 KB ile sınırlayarak yakalar.
- **Asenkron giriş:** Üst düzey `await` kullanan kodda asıl asenkron giriş noktasını bekler. Tarayıcıda tek iş parçacığı olduğundan, engelleyen giriş noktası kilitlenirdi.
- **Kültür:** Varsayılan kültür, sunucudaki gibi sabit kültürdür (invariant). Kültür verisi (ICU) tam yüklü olduğu için kod açıkça istediğinde `tr-TR` de çalışır.
- **Isınma:** `Prepare`, hazırlık sırasında küçük programlar derler; böylece kullanıcının ilk derlemesi yavaşlamaz.

### Süre sınırı (`csharpRunner.ts`)

- Süre sınırları ayrıdır: ilk yükleme için 180 s, derleme için 30 s, çalıştırma için 10 s.
- Sonsuz döngüde worker sonlandırılır; sayfa hiç donmaz. Sonraki çalıştırma yeni bir worker açar.
- Çalışma zamanı yüklenemezse ya da çökerse nedeni alıştırma panelinde gösterilir.
- Worker ileti işleyicisini `addEventListener` ile kurar. Çalışma zamanı başlarken `self.onmessage` doluysa `dotnet.create()` hiç bitmiyor.

## Sonuçlar

Ölçümler başsız Edge'de, yerel sunucuda (ağ gecikmesi yok) yapıldı. Süreler çalıştırmadan çalıştırmaya oynuyor; aralık olarak verildi.

| | |
| --- | --- |
| İndirme (brotli) | 7,4 MB, 71 dosya (ortak derleyici ve tam kültür verisiyle; ilk denemede 6,8 MB) |
| Çalışma zamanının açılması | 1–2,5 s |
| Derleyici hazırlığı (ısınma) | 4–8 s |
| Isındıktan sonra derleme | 30–700 ms |
| Bütün C# alıştırmaları | 128/129 kurala uydu (aşağıya bakın) |

En büyük parçalar (brotli): Roslyn C# 1,9 MB, CoreLib 1,2 MB, WebAssembly çalışma zamanı 0,95 MB, Roslyn ortak 0,87 MB.

### Doğrulama

- **`scripts/verify-csharp-browser.mjs`:** Önce deneme alanının betik kipini birkaç örnekle sınar (üst düzey `await`, ayrı hata çıktısı, çalışma ve derleme hataları, çıktı sınırı, İngilizce iletiler). Sonra `content/` altındaki bütün C# ders alıştırmalarını (Türkçe ve İngilizce) web uygulamasının kendi koduyla (`csharpRunner.ts` ve `csharp.ts`) tarayıcıda çalıştırır. Worker'a yayındakiyle aynı güvenlik politikası uygulanır. Kurallar sunucudaki `ServerExerciseContentTests` ile aynıdır:
  - Örnek çözüm hatasız çalışmalı ve bütün denetimleri geçmeli.
  - Başlangıç kodu derlenmeli ve en az bir denetimde kalmalı.
- **`web/src/lib/exercises/csharp.test.ts`:** Değerlendirmenin sunucudakiyle aynı kuralları izlediğini sınar.
- Deneme sırasında 16 serbest kod örneği de (LINQ, async/await, Regex, JSON, kültür, derleme ve çalışma hataları, sonsuz döngü, `System.IO` kısıtlaması) beklenen sonucu verdi.

## Sunucudan farkları

| Fark | Neden | Etkisi |
| --- | --- | --- |
| **Bellek ayırmayı ölçen denetimler** farklı sonuç verir | Tarayıcıdaki .NET kodu yorumlayıcıyla çalıştırır ve kendi iç işleri için bellek ayırır; sunucu JIT ile derleyip çalıştırır | "Kutulamayan sözlük anahtarı" alıştırmasının çözümü tarayıcıda "0 bayt" denetiminde kalıyor. Bu tür alıştırmalar `serverOnly: true` ile işaretlenir; panel bunlar için giriş yapmayı önerir, okuma sürümünde bir not gösterir. |
| **Gerçek eşzamanlılık yok** | WebAssembly tek iş parçacıklı; `Parallel.For` sırayla çalışır | Yarış durumu gösteren kod tarayıcıda yanlışlıkla doğru sonuç verebilir. Bugünkü alıştırmalar kurala uyuyor, çünkü başlangıç kodları başka bir denetimde (ör. `Interlocked` arayan desen) kalıyor. |
| **Çalışma hatalarının satırı yok** | Roslyn hata ayıklama bilgisini (PDB) üretirken bir arka plan işinin bitmesini eşzamanlı bekliyor; tek iş parçacığında bu bekleme bitemez. Tarayıcıda bu bilgi kapalı (`debugInformation: false`) | Çalışma hatasının iletisi görünür, satırı görünmez. Derleme hatalarının satırları etkilenmez. |
| **Tek tek denetimlerin süre sınırı yok** | Eşzamanlı bir sonsuz döngü tek iş parçacığında kesilemez | Süre sınırı bütün çalıştırmaya uygulanır; hangi denetimin takıldığı bildirilemez. |
| **Kullanıcının erişebildiği API yüzeyi** biraz farklı | Sunucu çalışma zamanının uygulama derlemelerine (CoreLib dahil), tarayıcı SDK'nın referans derlemelerine karşı derliyor | İzinli listedeki derlemelerde fark görülmedi. CoreLib'de olup referans kümesinde başka bir derlemede duran tipler (ör. `System.Diagnostics.StackTrace`) tarayıcıda yok. |

API kısıtlamalarının amacı da tarayıcıda farklı:
- **Sunucuda:** Kısıtlamalar sunucuyu korur.
- **Tarayıcıda:** Kod kullanıcının kendi makinesinde, tarayıcının yalıtımı içinde çalışır. Kısıtlamalar burada yalnızca iki ortamın aynı davranması için uygulanıyor.
- **Paylaşılan kod:** Başkasının yazdığı kodu çalıştıran bir özellik (paylaşılan bağlantı gibi) eklenirse güvenlik ayrıca ele alınmalı.

## Kararlar ve nedenleri

- **Budama kısmi:**
  - Kullanıcı kodu, izinli kütüphanelerin herhangi bir üyesini çağırabilir. Bu yüzden bu kütüphaneler ve CoreLib `TrimmerRootAssembly` ile tümüyle korunuyor. Kör budama, kullanılmamış bir metot çağrıldığında `MissingMethodException`'a yol açardı.
  - Kullanıcının hiç erişemediği kütüphaneler (XML, veri vb.) atılıyor.
  - Roslyn'in ve CoreLib'in kendi iç budama uyarısı (`IL2104`) görünür, ama derlemeyi kırmıyor.
- **`JsonSerializerIsReflectionEnabledByDefault=true`:** Budama açıkken SDK bunu kapatır; kullanıcı `JsonSerializer.Serialize(nesne)` yazabilmeli.
- **`UseSystemResourceKeys=false`:** Bu olmadan çalışma hataları "Arg_IndexOutOfRangeException" gibi anahtarlarla görünüyordu.
- **Tam kültür verisi (`BlazorWebAssemblyLoadAllGlobalizationData`):** Varsayılan parçalı yüklemede çalışma zamanı tarayıcının diline göre bir parça seçer; İngilizce bir tarayıcıya gelen parçada `tr-TR` yoktur. Bu SDK'da `WasmIncludeFullIcuData` okunmaz (CI'daki İngilizce Chrome'da "Türkçeye duyarlı ters indeks" bu yüzden düştü). Doğrulama betiği tarayıcıyı bu yüzden her makinede İngilizce açar.
- **Worker:** Süre sınırını gerçekten uygulamanın tek yolu bu. Tek iş parçacıklı WebAssembly'de kullanıcı kodu kesilemez; ancak worker sonlandırılabilir.

## CI

`.github/workflows/ci.yml` içindeki "C# tarayıcıda" işi her PR'da çalıştırıcıyı derler ve `verify-csharp-browser.mjs` ile bütün C# alıştırmalarını başsız Chrome'da sınar. Tarayıcıda farklı davranan bir alıştırma ya da çalışma zamanını engelleyen bir güvenlik politikası değişikliği birleştirilmeden yakalanır.

## Sonraki adımlar

- **Problemler:** Okuma sürümünde C# problem çözümleri de tarayıcıda çalışabilir.

## Yerelde çalıştırmak

```sh
node scripts/build-csharp-runner.mjs       # web/public/csharp; bir kez ve bu proje değişince
cd web && npm run dev                      # giriş yapmadan bir C# dersini açın
node scripts/verify-csharp-browser.mjs     # bütün C# alıştırmaları, ~5 dakika
```

Doğrulama betiği bilinen yerlerdeki ilk Chrome ya da Edge'i kullanır; başka bir Chromium tarayıcı için `BROWSER` ortam değişkenine yolunu verin. Argüman olarak bir süzgeç (ör. `csharp/ileri`) verilebilir.
