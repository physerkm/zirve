---
title: İstisnalar ve Kaynak Yönetimi
summary: Hatayı ne zaman fırlatmalı, ne zaman döndürmeli? try/catch/finally, throw ile throw ex farkı, istisna filtreleri, özel istisnalar, IDisposable ve using, async koddaki istisnalar.
level: beginner
---

İstisna sorularıyla görüşmeci, hata durumlarını sistematik düşünüp düşünmediğinizi ölçer. "Bütün kodu `try/catch` ile sarmak" yanlış yanıttır. Doğru yanıt, **hangi hatayı nerede yakalayacağınızı** ve yakalayamadığınızda kaynakların yine de temizlendiğini nasıl garanti ettiğinizi anlatır.

## İstisna ne zaman kullanılır

İstisna, bir metodun **sözünü tutamadığını** bildirir: `File.ReadAllText` dosyayı okuyamadıysa döndürecek anlamlı bir metin yoktur. İstisnalar ucuz değildir. Fırlatmak, yığın izini (stack trace) toplar ve çağrı zincirini geri sarar; sıcak bir döngüde normal akışı yönetmek için kullanılmamalıdır.

| Durum | Uygun yol |
| --- | --- |
| Programlama hatası (null argüman, geçersiz indeks) | İstisna fırlatın; düzeltilmesi gereken bir hatadır |
| Beklenen, sık bir sonuç (kullanıcı geçersiz sayı yazdı) | `TryParse` gibi `bool` döndüren bir metot |
| Ortam hatası (ağ, disk, veritabanı) | İstisna; anlamlı bir şey yapabilecek katmanda yakalayın |

```csharp
// Kötü: beklenen bir durum için istisna
try { var age = int.Parse(input); } catch (FormatException) { /* ... */ }

// İyi: Try deseni
if (!int.TryParse(input, out var age))
    return "Lütfen bir sayı girin.";
```

## try, catch, finally

```csharp
try
{
    var json = await File.ReadAllTextAsync(path);
    return JsonSerializer.Deserialize<Settings>(json)!;
}
catch (FileNotFoundException)
{
    return Settings.Default;                  // bu durumla ne yapacağımızı biliyoruz
}
catch (JsonException ex)
{
    throw new InvalidOperationException($"'{path}' geçerli bir ayar dosyası değil.", ex);
}
finally
{
    Console.WriteLine("Okuma denendi.");      // hata olsa da olmasa da çalışır
}
```

- `catch` blokları **yukarıdan aşağıya** denenir ve ilk uyan çalışır. Bu yüzden özel tipler önce, genel tipler sonra gelir. Tersini yazarsanız derleyici hata verir (CS0160).
- Yalnızca **anlamlı bir şey yapabileceğiniz** istisnayı yakalayın: kurtarmak, bağlam ekleyip yeniden fırlatmak ya da sınırda kaydetmek. `catch (Exception) { }` ile hatayı yutmak, hatayı kaybetmenin en kısa yoludur.
- `finally`, `try` içinden `return` edilse de, istisna fırlasa da çalışır. Çalışmadığı uç durumlar: süreç `Environment.FailFast` ile sonlandırılırsa ya da `StackOverflowException` olursa. Bu ikisi yakalanamaz.

## throw ile throw ex

Yakaladığınız istisnayı yeniden fırlatmanın iki yolu vardır ve fark mülakatlarda sık sorulur:

```csharp
catch (Exception ex)
{
    logger.LogError(ex, "Sipariş kaydedilemedi");
    throw;        // doğru: özgün yığın izi korunur
    // throw ex;  // yanlış: yığın izi BU satırdan başlar, hatanın asıl yeri kaybolur
}
```

Bağlam eklemek istiyorsanız yeni bir istisna fırlatıp özgününü **iç istisna** (inner exception) olarak verin: `throw new OrderException("...", ex);`. Böylece hem anlamlı bir mesaj hem de asıl neden korunur.

## İstisna filtreleri: when

C# 6 ile gelen `when`, bir `catch` bloğuna koşul ekler:

```csharp
catch (HttpRequestException ex) when (ex.StatusCode == HttpStatusCode.NotFound)
{
    return null;
}
```

Filtrenin `catch` içinde `if` yazıp `throw;` yapmaktan önemli bir farkı vardır: filtre koşulu **yığın geri sarılmadan önce** değerlendirilir. Koşul yanlışsa istisna hiç yakalanmamış gibi yoluna devam eder ve bellek dökümünde (dump) hatanın oluştuğu andaki durum korunur.

## Argüman denetimi

Metodun başında geçersiz girdiyi reddetmek (guard clause), hatanın kaynağına en yakın yerde ve anlaşılır bir mesajla yakalanmasını sağlar. Modern .NET bunun için hazır yardımcılar sunar:

```csharp
public void Transfer(Account from, Account to, decimal amount)
{
    ArgumentNullException.ThrowIfNull(from);                 // .NET 6
    ArgumentNullException.ThrowIfNull(to);
    ArgumentOutOfRangeException.ThrowIfNegativeOrZero(amount);  // .NET 8
    // ...
}
```

Bu yardımcılar parametre adını `CallerArgumentExpression` ile kendileri bulur; `nameof(amount)` yazmanız gerekmez. `ArgumentException.ThrowIfNullOrEmpty` ve `ThrowIfNullOrWhiteSpace` da dizgiler içindir.

## Özel istisnalar

Önce .NET'teki hazır tiplere bakın: `ArgumentException`, `InvalidOperationException`, `NotSupportedException`, `TimeoutException`. Özel bir istisna, ancak çağıran onu **ayrıca yakalayıp farklı bir şey yapacaksa** anlamlıdır.

```csharp
public sealed class InsufficientStockException(string sku, int requested, int available)
    : Exception($"'{sku}' için {requested} adet istendi, stokta {available} var.")
{
    public string Sku { get; } = sku;
    public int Requested { get; } = requested;
    public int Available { get; } = available;
}
```

- Adı `Exception` ile biter.
- Hatayı işlemek için gereken veriyi **özellik** olarak taşır; çağıranın mesajı ayrıştırması gerekmez.
- Eski kılavuzlarda görülen `[Serializable]` ve `SerializationInfo` alan kurucu artık gerekmez. Bu kurucu .NET 8'de geçersiz (obsolete) sayıldı (SYSLIB0051), çünkü dayandığı `BinaryFormatter` güvenlik nedeniyle kaldırıldı.

## Kaynakları serbest bırakmak: IDisposable ve using

Çöp toplayıcı yalnızca **belleği** yönetir. Dosya tanıtıcısı, ağ bağlantısı, veritabanı bağlantısı gibi yönetilmeyen kaynakların zamanında bırakılması sizin sorumluluğunuzdadır. Bu kaynakları tutan tipler `IDisposable` uygular. `using` ise `Dispose`'un, hata olsa bile çağrılmasını garanti eder:

```csharp
using (var connection = new SqlConnection(connectionString))
{
    connection.Open();
    // ...
}   // burada connection.Dispose() çağrılır

// C# 8: using bildirimi; değişken kapsamının (metodun) sonunda Dispose edilir
using var reader = new StreamReader(path);
var firstLine = reader.ReadLine();
```

`using`, derleyicinin sizin yerinize yazdığı bir `try/finally`'dir:

```csharp
var reader = new StreamReader(path);
try { /* ... */ }
finally { reader?.Dispose(); }
```

Asenkron temizlik gerektiren tipler (`DbContext`, `Stream`'lerin çoğu) `IAsyncDisposable` da uygular. Onları `await using` ile kullanın.

Kendi tipiniz bir `IDisposable` alan tutuyorsa, o da `IDisposable` uygulamalı ve `Dispose` içinde tuttuğu nesneyi bırakmalıdır. Yalnızca yönetilen nesneler tutan bir sınıf için basit bir `Dispose` yeterlidir. Sonlandırıcı (`~Finalizer`) gerektiren, yönetilmeyen tanıtıcıyı doğrudan tutan sınıflar ise bugün nadirdir; onların yerine `SafeHandle` kullanılır.

## Taşma denetimi: checked

C#'ta tam sayı aritmetiği varsayılan olarak **denetimsizdir**: `int.MaxValue + 1` sessizce `int.MinValue` olur. Taşmanın hata sayılması gereken yerlerde `checked` kullanın:

```csharp
int max = int.MaxValue;
int wrapped = unchecked(max + 1);    // -2147483648
int safe = checked(max + 1);         // OverflowException
```

Para gibi hesaplamalarda sessiz taşma ciddi bir hatadır. Proje genelinde `<CheckForOverflowUnderflow>true</CheckForOverflowUnderflow>` ile denetimi açmak da bir seçenektir.

## Async koddaki istisnalar

- `await`, görevin istisnasını **olduğu gibi** yeniden fırlatır; `try/catch` senkron koddaki gibi çalışır.
- `Task.WhenAll` birden çok görevi bekler. Birkaçı hata verirse `await` yalnızca **ilkini** fırlatır; hepsine görevin `Exception` özelliğindeki (`AggregateException`) `InnerExceptions` listesinden ulaşılır.
- `.Result` ve `.Wait()` istisnayı `AggregateException` içine sarar ve ayrıca kilitlenmeye yol açabilir. `await` kullanın.
- `async void` bir metotta fırlayan istisna çağırana ulaşmaz ve süreci çökertebilir. `async void` yalnızca olay işleyicileri içindir.

## Mülakatta sorulur

- **"`finally` her zaman çalışır mı?"** Normal akışta, `return`'de ve istisnada evet. `Environment.FailFast`, `StackOverflowException` ya da sürecin dışarıdan öldürülmesi durumunda hayır.
- **"Hataları istisna yerine sonuç nesnesiyle (Result) döndürmek doğru mu?"** Beklenen iş kuralı hataları (stok yetersiz, doğrulama hatası) için `Result<T>` benzeri bir tip, akışı açık ve ucuz kılar. Beklenmedik hatalar için istisna kalmalıdır. İkisini karıştırmamak, ekip içinde bir kural koymak önemlidir.
- **"Web API'de istisnalar nerede yakalanmalı?"** Her uç noktada değil, merkezi olarak: ASP.NET Core'da `IExceptionHandler` (.NET 8) ve `ProblemDetails` ile. Ayrıntısı "İstek Hattı, Middleware ve Dependency Injection" dersindedir.

## Özet

- İstisna, bir metodun sözünü tutamadığını bildirir. Beklenen, sık durumlar için Try deseni kullanın.
- Yalnızca anlamlı bir şey yapabileceğiniz istisnayı yakalayın; hatayı yutmayın.
- Yeniden fırlatırken `throw;` yazın. `throw ex;` yığın izini siler; bağlam eklemek için iç istisna kullanın.
- `when` filtresi yığını geri sarmadan karar verir.
- `using` ve `await using`, kaynakların hata olsa bile bırakılmasını garanti eder.
- Tam sayı taşması varsayılan olarak sessizdir; gereken yerde `checked` kullanın.
