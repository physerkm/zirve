# Deneme: C#'ı tarayıcıda çalıştırmak

**Soru:** zirve.web.app gibi sunucusu olmayan bir sitede, giriş yapmadan C# kodu derlenip çalıştırılabilir mi?

**Kısa cevap:** Evet. Tarayıcı, sunucuyla **aynı derleyiciyi** (`src/Zirve.CSharp`) .NET'in WebAssembly çalışma zamanında, bir Web Worker içinde çalıştırıyor. Sitedeki 129 C# alıştırmasının 128'i tarayıcıda sunucuyla aynı sonucu veriyor. Bunun bedeli ilk ziyarette yaklaşık 7,4 MB indirme ve birkaç saniyelik hazırlık.

Bu klasör hâlâ bir denemedir. Sitenin hiçbir sayfası bunu kullanmıyor ve çözüme (`Zirve.slnx`) eklenmedi.

## Nasıl çalışıyor?

```
sayfa (runner.js) ──postMessage──▶ worker.js ──JSExport──▶ Program.cs ──▶ Zirve.CSharp.CSharpCompiler
     ▲  süre aşılırsa worker'ı sonlandırır ve yenisini açar                  (sunucuyla aynı derleyici)
```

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

### Süre sınırı (`runner.js`)

- Derleme ve çalıştırmanın süre sınırları ayrıdır: derleme için 30 s, çalıştırma için 5 s.
- Sonsuz döngüde worker sonlandırılır; sayfa hiç donmaz.
- Worker başlatılamazsa nedeni ve hata yığını sayfaya iletilir.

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

### Doğrulama betikleri

- **`measure.mjs`:** 16 serbest kod denemesinin hepsi beklenen çıktıyı veriyor.
  - Dil ve kütüphane: LINQ, record, async/await, BigInteger, Regex, yansımalı JSON, koleksiyonlar, `Channel`, `Parallel.For`, kültür.
  - Hata ve sınırlar: derleme hatası, çalışma hatası, sonsuz döngü.
  - Kısıtlamalar: Sunucudaki gibi `System.IO` ve `System.Linq.Expressions` reddediliyor.
- **`verify-exercises.mjs`:** `content/` altındaki bütün C# ders alıştırmalarını (129 alıştırma, Türkçe ve İngilizce) tarayıcıda çalıştırır. Kurallar sunucudaki `ServerExerciseContentTests` ile aynıdır:
  - Örnek çözüm hatasız çalışmalı ve bütün denetimleri geçmeli.
  - Başlangıç kodu derlenmeli ve en az bir denetimde kalmalı.

## Sunucudan farkları

| Fark | Neden | Etkisi |
| --- | --- | --- |
| **Bellek ayırmayı ölçen denetimler** farklı sonuç verir | Tarayıcıdaki .NET kodu yorumlayıcıyla çalıştırır ve kendi iç işleri için bellek ayırır; sunucu JIT ile derleyip çalıştırır | "Kutulamayan sözlük anahtarı" alıştırmasının çözümü tarayıcıda "0 bayt" denetiminde kalıyor. **Bu tür alıştırmalar sunucuda çalışmalı.** |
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
- **Tam kültür verisi (`WasmIncludeFullIcuData`):** Varsayılan parçalı yükleme yalnızca tarayıcının diline göre bir alt küme getirir.
- **Worker:** Süre sınırını gerçekten uygulamanın tek yolu bu. Tek iş parçacıklı WebAssembly'de kullanıcı kodu kesilemez; ancak worker sonlandırılabilir.

## Sonraki adımlar

1. **Okuma sürümünde kullanmak:**
   - C# alıştırmaları ve deneme alanı bu çalıştırıcıyı kullanmalı.
   - Bellek ölçen alıştırmalar, alıştırma dosyasında sunucuda çalışacağı belirtilerek tarayıcıdan hariç tutulmalı. Okuma sürümünde bunlar için bir not gösterilmeli.
   - `output` ve `pattern` denetimlerinin değerlendirmesi, sunucudaki `ExerciseJudge` ile aynı biçimde web tarafına taşınmalı.
2. **Paketi yalnızca gerektiğinde indirmek:**
   - 7,4 MB, kullanıcı C# içeren bir sayfaya girdiğinde indirilmeli; ana sayfada değil.
   - Kod yazılırken arka planda ısınmalı.
   - Tarayıcı önbelleği sayesinde ikinci ziyarette indirme olmaz.
3. **CI'a almak:** Proje çözüme eklenmeli; `verify-exercises.mjs` CI'da çalışmalı.

## Yerelde çalıştırmak

```sh
dotnet publish -c Release
node serve.mjs                                   # http://localhost:5190/
node measure.mjs http://localhost:5190/ bin/Release/net10.0/publish/wwwroot
node verify-exercises.mjs http://localhost:5190/  # bütün C# alıştırmaları, ~6 dakika
```

Betikler varsayılan olarak Edge'i kullanır; başka bir Chromium tarayıcı için `BROWSER` ortam değişkenine yolunu verin. `verify-exercises.mjs`'e ikinci argüman olarak bir süzgeç (ör. `csharp/ileri`) verilebilir.
