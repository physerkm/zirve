---
title: Yapılandırma ve Options Deseni
summary: Ayarlar nereden gelir, hangisi hangisini ezer, gizli değerler nerede durur? Yapılandırma kaynakları, ortamlar, IOptions, IOptionsSnapshot ve IOptionsMonitor farkı, adlandırılmış seçenekler ve açılışta doğrulama.
level: intermediate
---

Bağlantı dizgisi, dış servis adresi, özellik bayrağı: her uygulama ortama göre değişen değerlere ihtiyaç duyar. Mülakatta yapılandırma sorusu basit görünür, ama asıl ölçülen şudur: **yanlış bir ayar üretimde sessizce yanlış davranışa mı yol açıyor, yoksa uygulama hiç açılmıyor mu?** İkincisi her zaman tercih edilir.

## Yapılandırma kaynakları ve katmanlar

ASP.NET Core yapılandırması, birden çok **sağlayıcıdan** (provider) okunan anahtar-değer çiftlerinden oluşur. `WebApplication.CreateBuilder` varsayılan olarak şu kaynakları bu sırayla ekler. **Sonra eklenen, öncekini ezer:**

1. `appsettings.json`
2. `appsettings.{Ortam}.json` (ör. `appsettings.Production.json`)
3. Kullanıcı gizlileri (yalnızca `Development` ortamında)
4. Ortam değişkenleri
5. Komut satırı argümanları

Bu sıra bilinçlidir: depodaki dosyalar varsayılanları taşır, dağıtım ortamı ise ortam değişkenleriyle bunları ezer. Aynı Docker imajı her ortamda değişmeden çalışır; yalnızca dışarıdan verilen değerler değişir.

Hiyerarşi anahtarlarda `:` ile ifade edilir. JSON'daki iç içe yapı düzleştirilir:

```json
{ "Smtp": { "Host": "localhost", "Port": 25 }, "Hosts": ["a", "b"] }
```

| Anahtar | Değer |
| --- | --- |
| `Smtp:Host` | `localhost` |
| `Smtp:Port` | `25` |
| `Hosts:0`, `Hosts:1` | `a`, `b` |

- Anahtarlar **büyük/küçük harfe duyarsızdır**: `smtp:host` ile `Smtp:Host` aynı anahtardır.
- Ortam değişkenlerinde `:` her işletim sisteminde kullanılamadığı için yerine `__` (iki alt çizgi) yazılır: `Smtp__Port=587`, `Smtp:Port` anahtarını ezer.
- Bütün değerler aslında dizgidir; tipe dönüşüm bağlama sırasında yapılır.

## Ortamlar

Uygulamanın hangi ortamda çalıştığını `ASPNETCORE_ENVIRONMENT` (ya da `DOTNET_ENVIRONMENT`) değişkeni belirler. **Hiçbiri tanımlı değilse ortam `Production` sayılır.** Bu güvenli bir varsayılandır: ayrıntılı hata sayfası gibi geliştirme özellikleri yanlışlıkla üretimde açılmaz.

```csharp
if (app.Environment.IsDevelopment())
{
    app.MapOpenApi();
}
```

Yerelde ortamı genellikle `Properties/launchSettings.json` ayarlar. Bu dosya yalnızca `dotnet run` ve IDE içindir; yayına alınan uygulamada etkisi yoktur.

Ortama göre davranışı kodda `if` ile dallandırmak yerine mümkün olduğunca **ayarla** farklılaştırın. "Geliştirmede sahte e-posta servisi kullan" kuralı bir `if (IsDevelopment())`'tan çok bir ayar değeriyle (`Email:Provider = "Fake"`) daha kolay test edilir ve değiştirilir.

## Gizli değerler

Parolalar, API anahtarları ve bağlantı dizgileri **depoya girmemelidir**. Bir kez commit edilen gizli değer, silinse bile geçmişte kalır ve değiştirilmesi gerekir.

| Ortam | Nerede durur |
| --- | --- |
| Geliştirme | Kullanıcı gizlileri: `dotnet user-secrets set "Smtp:Password" "..."`. Değer proje klasörünün dışında, kullanıcı profilinde saklanır. Şifrelenmez; yalnızca depoya girmesini önler. |
| Container / Kubernetes | Ortam değişkeni ya da dosya olarak bağlanan gizli (`AddKeyPerFile`) |
| Bulut | Azure Key Vault, AWS Secrets Manager gibi bir gizli deposu; mümkünse parola yerine yönetilen kimlik (managed identity) |

## Options deseni: tipli ayarlar

`IConfiguration["Smtp:Port"]` gibi dizgi anahtarlarla okumak yazım hatasına açıktır ve her seferinde tip dönüşümü gerektirir. Options deseni bir yapılandırma bölümünü tipli bir sınıfa bağlar:

```csharp
public sealed class SmtpOptions
{
    public const string Section = "Smtp";

    [Required] public string Host { get; set; } = "";
    [Range(1, 65535)] public int Port { get; set; } = 587;
    public bool UseTls { get; set; } = true;
}

builder.Services.AddOptions<SmtpOptions>()
    .BindConfiguration(SmtpOptions.Section)
    .ValidateDataAnnotations()
    .ValidateOnStart();

public sealed class EmailSender(IOptions<SmtpOptions> options)
{
    private readonly SmtpOptions _smtp = options.Value;
}
```

Bağlayıcının iki sessiz davranışı mülakatlarda sık sorulur:

- Yapılandırmada **olmayan** bir özellik, sınıftaki varsayılan değerinde kalır. JSON'da `"Prot": 25` diye yazım hatası yaparsanız `Port` sessizce `587` kalır.
- Sınıfta karşılığı olmayan bir anahtar da sessizce **yok sayılır**. Bunu hataya çevirmek için: `.BindConfiguration(SmtpOptions.Section, o => o.ErrorOnUnknownConfiguration = true)`.

## IOptions, IOptionsSnapshot, IOptionsMonitor

Üç arayüz de aynı ayarı verir. Fark, değerin **ne zaman hesaplandığında** ve **hangi servislerde kullanılabildiğindedir**:

| | `IOptions<T>` | `IOptionsSnapshot<T>` | `IOptionsMonitor<T>` |
| --- | --- | --- | --- |
| Ömrü | Singleton | Scoped | Singleton |
| Değer | İlk erişimde bir kez hesaplanır, hiç değişmez | Her istekte (kapsamda) yeniden hesaplanır | `CurrentValue` her zaman güncel değeri verir |
| Dosya değişince | Görmez | Sonraki istekte görür | Hemen görür; `OnChange` ile haber verir |
| Singleton servise enjekte | Olur | **Olmaz** (tutsak bağımlılık) | Olur |
| Adlandırılmış seçenek | Hayır | `Get(ad)` | `Get(ad)` |

`appsettings.json` varsayılan olarak `reloadOnChange: true` ile eklenir. Yani dosya değiştiğinde `IConfiguration` güncellenir, ama bunu `IOptions<T>` kullanan kod görmez.

Pratik kural:

- Ayar uygulama çalışırken değişmeyecekse **`IOptions<T>`**. Çoğu durum budur.
- İstek başına güncel değer gerekiyorsa ve servis scoped ya da transient ise **`IOptionsSnapshot<T>`**.
- Singleton bir servis değişikliği görmek zorundaysa (ör. bir arka plan işi) **`IOptionsMonitor<T>`**.

Singleton bir servise `IOptionsSnapshot<T>` enjekte etmek, scoped bir servisi singleton'a hapsetmektir. Geliştirme ortamında kapsam doğrulaması bunu açılışta `InvalidOperationException` ile yakalar.

## Adlandırılmış seçenekler

Aynı tipten birden çok yapılandırma gerektiğinde (ör. iki farklı ödeme sağlayıcısı) seçenekler adla kaydedilir:

```csharp
builder.Services.Configure<PaymentOptions>("Stripe", builder.Configuration.GetSection("Payments:Stripe"));
builder.Services.Configure<PaymentOptions>("Iyzico", builder.Configuration.GetSection("Payments:Iyzico"));

public sealed class PaymentGateway(IOptionsMonitor<PaymentOptions> options)
{
    public PaymentOptions For(string provider) => options.Get(provider);
}
```

## Doğrulama: hatalı ayarla açılmayın

Doğrulanmayan bir ayar hatası, ancak o ayarın kullanıldığı ilk istekte, belki saatler sonra ortaya çıkar. `ValidateOnStart()` doğrulamayı **uygulama açılırken** çalıştırır; hatalı ayarla uygulama hiç ayağa kalkmaz ve dağıtım hemen başarısız olur. Kubernetes'teki kademeli güncellemede yeni pod hazır hâle gelmediği için eski sürüm trafiği karşılamaya devam eder.

Doğrulama yolları:

```csharp
builder.Services.AddOptions<SmtpOptions>()
    .BindConfiguration(SmtpOptions.Section)
    .ValidateDataAnnotations()                                        // nitelikler
    .Validate(o => Uri.CheckHostName(o.Host) != UriHostNameType.Unknown,
              "Host geçerli bir sunucu adı değil.")                     // tek bir kural
    .ValidateOnStart();
```

Daha kapsamlı kurallar için `IValidateOptions<T>` uygulayan bir sınıf yazılır. .NET 8 ile gelen kaynak üreteci, DataAnnotations doğrulamasını derleme anında üretir; yansıma kullanmaz ve Native AOT ile uyumludur:

```csharp
[OptionsValidator]
public partial class SmtpOptionsValidator : IValidateOptions<SmtpOptions> { }

builder.Services.AddSingleton<IValidateOptions<SmtpOptions>, SmtpOptionsValidator>();
```

Benzer şekilde yapılandırma bağlamanın kendisi de .NET 8'den beri kaynak üreteciyle yapılabilir: `<EnableConfigurationBindingGenerator>true</EnableConfigurationBindingGenerator>`. Native AOT yayınında bu otomatik olarak açılır.

## Mülakatta sorulur

- **"Aynı anahtar hem `appsettings.json`'da hem ortam değişkeninde varsa hangisi kazanır?"** Ortam değişkeni; sonra eklenen kaynak öncekini ezer. Komut satırı ikisini de ezer.
- **"Ortam değişkeniyle iç içe bir ayarı nasıl ezerim?"** `:` yerine `__` kullanarak: `ConnectionStrings__Default`.
- **"`IOptions` ile `IOptionsMonitor` farkı?"** `IOptions` değeri bir kez okur ve hiç değiştirmez. `IOptionsMonitor` singleton'dır, her zaman güncel değeri verir ve değişikliği haber verir.
- **"Singleton bir serviste güncel ayar lazım; `IOptionsSnapshot` kullanabilir miyim?"** Hayır; o scoped'dır. `IOptionsMonitor` kullanın.
- **"Eksik ya da hatalı bir ayarı nasıl erkenden yakalarsınız?"** Options doğrulaması ve `ValidateOnStart()`. Uygulama hatalı ayarla hiç açılmaz.

## Özet

- Yapılandırma katmanlıdır: JSON dosyaları → ortama özel JSON → kullanıcı gizlileri → ortam değişkenleri → komut satırı. Sonraki öncekini ezer.
- Anahtarlar büyük/küçük harfe duyarsızdır; ortam değişkenlerinde `:` yerine `__` yazılır.
- Ortam tanımlı değilse `Production` sayılır.
- Gizli değerler depoya girmez: geliştirmede kullanıcı gizlileri, üretimde ortam değişkeni ya da gizli deposu.
- Ayarları Options deseniyle tipli sınıflara bağlayın. Bağlayıcı yazım hatalarını sessizce geçer; doğrulama ekleyin.
- Değişmeyen ayar için `IOptions`, istek başına güncel değer için `IOptionsSnapshot`, singleton'da güncel değer için `IOptionsMonitor`.
- `ValidateOnStart()` ile hatalı ayar, uygulama açılırken yakalanır.
