# Deneme: C#'ı tarayıcıda çalıştırmak

**Soru:** zirve.web.app gibi sunucusu olmayan bir sitede, giriş yapmadan C# kodu derlenip çalıştırılabilir mi?

**Kısa cevap:** Evet. Roslyn, .NET'in WebAssembly çalışma zamanında bir Web Worker içinde çalışıyor. Bunun bedeli ilk ziyarette yaklaşık 6,8 MB indirme ve birkaç saniyelik hazırlık.

Bu klasör yalnızca bir denemedir. Sitenin hiçbir sayfası bunu kullanmıyor ve çözüme (`Zirve.slnx`) eklenmedi.

## Nasıl çalışıyor?

```
sayfa (runner.js) ──postMessage──▶ worker.js ──JSExport──▶ Program.cs (Roslyn)
     ▲  süre aşılırsa worker'ı sonlandırır ve yenisini açar
```

- **`Program.cs`**
  - Kodu Roslyn ile bellekte derler (`Compile`).
  - Derlenen kodu ayrı ve toplanabilir bir `AssemblyLoadContext` içinde çalıştırır (`RunAsync`).
  - Konsol çıktısını 64 KB ile sınırlayarak yakalar.
  - Üst düzey `await` kullanan kodda asıl asenkron giriş noktasını bekler. Tarayıcıda tek iş parçacığı olduğundan engelleyen giriş noktası kilitlenirdi.
- **Başvuru derlemeleri**
  - SDK'nın kendi hedefleme paketinden alınır ve derlemeye gömülür; ek paket ya da ayrı indirme yok.
  - Liste, sunucudaki `src/Zirve.Runner/CSharp/CSharpCompiler.cs` ile aynıdır.
- **Isınma:** `Prepare`, hazırlık sırasında küçük bir program derler; ilk derleme bu yüzden yavaşlamaz.
- **`runner.js`**
  - Derleme ve çalıştırmanın süre sınırları ayrıdır: derleme için 30 s, çalıştırma için 5 s.
  - Sonsuz döngüde worker sonlandırılır; sayfa hiç donmaz.

## Sonuçlar

Ölçümler başsız Edge'de, yerel sunucuda (ağ gecikmesi yok) yapıldı. Süreler çalıştırmadan çalıştırmaya oynuyor; aralık olarak verildi.

| | Budamasız | **Budamalı (varsayılan)** |
| --- | --- | --- |
| İndirme (brotli) | 9,8 MB, 179 dosya | **6,8 MB, 66 dosya** |
| Çalışma zamanının açılması | 2–4 s | 2–4 s |
| Derleyici hazırlığı (ısınma) | 4–6 s | 4–9 s |
| Isındıktan sonra derleme | 30–650 ms | 40–700 ms |
| Süre aşımından sonra yeniden hazırlık | 4–7 s | 4–6 s |

En büyük parçalar (brotli): Roslyn C# 1,9 MB, CoreLib 1,2 MB, WebAssembly çalışma zamanı 0,95 MB, Roslyn ortak 0,87 MB.

`measure.mjs`, 16 denemenin hepsini iki derlemede de beklenen çıktıyla geçti:
- **Dil ve kütüphane:** LINQ, record, async/await, BigInteger, Regex, yansımalı JSON, `PriorityQueue`, `ImmutableArray`, `Channel`, `Parallel.For`, LINQ ifade ağaçları.
- **Hata ve sınırlar:** derleme hatası, çalışma hatası, sonsuz döngü, dosya erişimi.

## Kararlar ve nedenleri

- **Budama kısmi:**
  - Kullanıcı kodu, izinli kütüphanelerin herhangi bir üyesini çağırabilir. Bu yüzden bu kütüphaneler ve CoreLib `TrimmerRootAssembly` ile tümüyle korunuyor.
  - Kör budama, kullanılmamış bir metot çağrıldığında `MissingMethodException`'a yol açardı.
  - Kullanıcının hiç erişemediği kütüphaneler (XML, veri vb.) atılıyor.
  - Roslyn'in ve CoreLib'in kendi iç budama uyarısı (`IL2104`) görünür ama derlemeyi kırmıyor.
- **`JsonSerializerIsReflectionEnabledByDefault=true`:** Budama açıkken SDK bunu kapatır; kullanıcı `JsonSerializer.Serialize(nesne)` yazabilmeli.
- **`UseSystemResourceKeys=false`:** Bu olmadan çalışma hataları "Arg_IndexOutOfRangeException" gibi anahtarlarla görünüyordu.
- **Worker:** Süre sınırını gerçekten uygulamanın tek yolu bu. Tek iş parçacıklı WebAssembly'de kullanıcı kodu kesilemez; ancak worker sonlandırılabilir.

## Sunucudaki çalıştırıcıdan farkları

- **API kısıtlama denetimi (`ApiRestrictionAnalyzer`) yok.**
  - Tarayıcıda kod kullanıcının kendi makinesinde, tarayıcının yalıtımı içinde çalışır; sunucuya bir risk taşımaz.
  - Yine de kullanıcı kodu yansımayla worker'ın JavaScript ortamına ulaşabilir. Bu, kişinin kendi tarayıcı konsoluna kod yapıştırmasına denk.
  - Başkasının yazdığı kodu çalıştıran bir özellik (paylaşılan bağlantı gibi) eklenirse bu ayrıca ele alınmalı.
- **`InvariantGlobalization=true`:** Kültüre bağlı biçimlendirme sabit kültürle çalışır (`"istanbul".ToUpper()` → `ISTANBUL`). ICU eklemek indirmeyi büyütür.
- **Alıştırma denetimleri (`CompileExercise`) taşınmadı.** Bir sonraki adımda yapılacak iş budur.

## Sonraki adım için öneri

Tarayıcıda C# uygulanabilir. Siteye eklemek için:

1. **Derleyici kodunu paylaşmak:** Sunucudaki `CSharpCompiler`'ın alıştırma kısmı ortak bir kütüphaneye ayrılmalı. Sunucu ve tarayıcı aynı kodu kullanmalı.
2. **Okuma sürümünde kullanmak:** C# alıştırmaları ve deneme alanı bu çalıştırıcıyı kullanmalı.
3. **Paketi yalnızca gerektiğinde indirmek:**
   - 6,8 MB, kullanıcı C# içeren bir sayfaya girdiğinde indirilmeli; ana sayfada değil.
   - Kod yazılırken arka planda ısınmalı.
   - Tarayıcı önbelleği sayesinde ikinci ziyarette indirme olmaz.
4. **CI'a almak:** Proje çözüme eklenmeli; `measure.mjs` yerine bir uçtan uca test yazılmalı.

AOT derlemesi (`wasm-tools` iş yükü) derlemeyi hızlandırabilir ama indirmeyi belirgin biçimde büyütür. Ancak ölçümle karar verilmeli.

## Yerelde çalıştırmak

```sh
dotnet publish -c Release
node serve.mjs                       # http://localhost:5190/
node measure.mjs http://localhost:5190/ bin/Release/net10.0/publish/wwwroot
```

`measure.mjs` varsayılan olarak Edge'i kullanır; başka bir Chromium tarayıcı için `BROWSER` ortam değişkenine yolunu verin.
