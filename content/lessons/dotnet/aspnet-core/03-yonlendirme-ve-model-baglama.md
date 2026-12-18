---
title: Yönlendirme, Model Bağlama ve Doğrulama
summary: Bir HTTP isteği hangi uç noktaya gider, parametreler nereden dolar ve ne zaman doğrulanır? Rota şablonları ve kısıtlar, rota önceliği, bağlantı üretme, bağlama kaynaklarının sırası, AsParameters, özel bağlama ve .NET 10 yerleşik doğrulaması.
level: intermediate
---

Minimal API'de bir uç nokta yazmak kolaydır. Zorluk, bir şey beklendiği gibi çalışmadığında başlar: istek neden `404` döndü, parametre neden `null` geldi, neden `400` alındı? Bu dersteki üç mekanizmayı bilmek, bu soruları tahminle değil kuralla yanıtlamanızı sağlar:

- **Yönlendirme** (routing): isteğin hangi uç noktaya gideceğine karar verir.
- **Model bağlama** (model binding): uç noktanın parametrelerini isteğin parçalarından doldurur.
- **Doğrulama** (validation): bağlanan değerlerin kurallara uyup uymadığını, uç nokta çalışmadan önce denetler.

## Uç nokta yönlendirme

ASP.NET Core'da yönlendirme iki adımda çalışır. Önce yönlendirme ara katmanı isteği bir uç noktayla **eşleştirir**. Sonra, aradaki ara katmanlar çalıştıktan sonra, uç nokta **yürütülür**. Arada kalan ara katmanlar seçilen uç noktayı görebilir. Kimlik doğrulama ve yetkilendirme bu yüzden "bu uç nokta `RequireAuthorization` istiyor mu?" sorusunu yanıtlayabilir.

`WebApplication`, `UseRouting` ve `UseEndpoints`'i sizin yerinize ekler. Eski şablonlarda gördüğünüz bu iki çağrıyı bugün yazmanız gerekmez.

## Rota şablonları ve kısıtlar

```csharp
app.MapGet("/products", ListProducts);                       // sabit parça
app.MapGet("/products/{id:int}", GetProduct);                 // parametre + tip kısıtı
app.MapGet("/products/{slug:regex(^[a-z0-9-]+$)}", BySlug);   // düzenli ifade kısıtı
app.MapGet("/reports/{year:int:min(2000)}/{month:range(1,12)?}", Report);  // isteğe bağlı
app.MapGet("/files/{**path}", ServeFile);                     // her şeyi yakalayan (catch-all)
```

| Sözdizimi | Anlamı |
| --- | --- |
| `{id}` | Bir yol parçasını yakalar |
| `{id?}` | İsteğe bağlı parametre |
| `{page=1}` | Varsayılan değer |
| `{id:int}`, `{id:guid}`, `{on:bool}` | Tip kısıtı |
| `{name:minlength(3)}`, `{n:range(1,10)}` | Değer kısıtı |
| `{**path}` | Kalan bütün yolu yakalar; `/` karakterleri kodlanmadan kalır |

Kısıtlar **eşleştirme** içindir, doğrulama için değildir. `/products/abc` isteği `{id:int}` şablonuyla eşleşmez ve başka bir uç nokta yoksa `404` döner, `400` değil. "Kimlik sayı olmalı" gibi bir kuralı kullanıcıya bildirmek istiyorsanız kısıtı kaldırıp doğrulamayı uç noktada yapın.

## Rota önceliği

Birden çok şablon aynı isteğe uyabilir. ASP.NET Core, tanımlama sırasına değil **özgüllüğe** bakar. Kabaca daha özgül olan kazanır:

1. Sabit parça (`/products/new`)
2. Kısıtlı parametre (`/products/{id:int}`)
3. Kısıtsız parametre (`/products/{slug}`)
4. Her şeyi yakalayan (`/products/{**rest}`)

Bu yüzden `/products/new` ile `/products/{id}`'yi hangi sırayla tanımladığınız fark etmez; `/products/new` her zaman sabit parçaya gider. İki şablon aynı derecede özgülse ve ikisi de isteğe uyuyorsa çalışma zamanında `AmbiguousMatchException` fırlar. Bu genellikle aynı rotanın yanlışlıkla iki kez tanımlandığını gösterir.

## Bağlantı üretme

URL'leri dizgi birleştirerek kurmak, rota değiştiğinde sessizce bozulur. Uç noktaya bir ad verin ve bağlantıyı addan üretin:

```csharp
app.MapGet("/orders/{id:guid}", GetOrder).WithName("GetOrder");

app.MapPost("/orders", (CreateOrder request) =>
{
    var order = Order.Create(request);
    // Location başlığı: /orders/3f2c…
    return TypedResults.CreatedAtRoute(order, "GetOrder", new { id = order.Id });
});
```

`LinkGenerator`, uç nokta dışında da (ör. bir e-posta servisinde) aynı işi yapar: `links.GetPathByName("GetOrder", new { id })`.

## Bağlama kaynakları ve sırası

Minimal API, her parametre için aşağıdaki kaynakları **sırayla** dener ve **ilk uyanı** kullanır. Uyan kaynakta bağlama başarısız olursa başka kaynağa geçmez. Parametre isteğe bağlı değilse istek `400` ile reddedilir.

1. **Açık nitelik:** `[FromRoute]`, `[FromQuery]`, `[FromHeader]`, `[FromBody]`, `[FromForm]`, `[FromServices]`, `[FromKeyedServices]` (.NET 8)
2. **Bilinen özel tipler:** `HttpContext`, `HttpRequest`, `HttpResponse`, `CancellationToken`, `ClaimsPrincipal`, `IFormFile`, `IFormCollection`, `Stream`
3. Tipin statik bir **`BindAsync`** metodu varsa o çalışır.
4. **Basit tipler** (`string` ya da statik `TryParse` metodu olanlar: `int`, `Guid`, `DateOnly`…): adı bir rota parametresiyle aynıysa **rotadan**, değilse **sorgu dizgisinden**.
5. Basit tip dizileri (`int[]`, `string[]`): gövdesi olmayan isteklerde (GET gibi) sorgu dizgisinden (`?tag=a&tag=b`).
6. DI kapsayıcısında kayıtlı bir **servis** tipi ise kapsayıcıdan.
7. Hiçbiri değilse **gövdeden**, JSON olarak.

```csharp
app.MapGet("/stores/{storeId:int}/products",
    (int storeId,                     // 4: rotada aynı adlı parametre var → rotadan
     int page,                        // 4: rotada yok → sorgudan (?page=2); yoksa 400
     string? sort,                    // 4: sorgudan; null olabildiği için isteğe bağlı
     [FromHeader(Name = "X-Tenant")] string tenant,   // 1: başlıktan
     ProductService service,          // 6: DI'dan
     CancellationToken ct)            // 2: isteğin iptal belirteci
    => service.ListAsync(storeId, page, sort, tenant, ct));
```

Sık karşılaşılan durumlar:

- **İsteğe bağlı parametre:** Null olabilen tip (`int?`, `string?`) ya da varsayılan değer (`int page = 1`). İkisi de yoksa ve değer gelmezse `400` döner.
- **Bir uç noktada tek gövde:** JSON gövdesinden yalnızca bir parametre bağlanabilir. Birden çok değeri tek bir istek tipinde toplayın.
- **Form verisi (.NET 8):** `[FromForm]` ve `IFormFile` artık minimal API'de desteklenir. Form bağlayan uç noktalar varsayılan olarak **antiforgery** doğrulaması ister. Tarayıcı dışından çağrılan bir API'de bunu bilinçli olarak `.DisableAntiforgery()` ile kapatırsınız.
- **Gövdeyi kendiniz okumak:** Parametre olarak `HttpRequest` ya da `Stream` alırsanız gövdeyi çerçeve okumaz. Bu yol, büyük yüklemeleri akış hâlinde işlemek içindir.

## AsParameters: uzun imzaları toplamak

Parametre listesi uzadığında `[AsParameters]` ile bir tipe toplanabilir. Tipin her özelliği, yukarıdaki kurallara göre ayrı ayrı bağlanır:

```csharp
public record struct ProductQuery(
    int StoreId,                                              // rotadan
    int Page = 1,                                             // sorgudan, varsayılanlı
    string? Sort = null,                                      // sorgudan
    [FromHeader(Name = "X-Tenant")] string? Tenant = null);   // başlıktan

app.MapGet("/stores/{storeId:int}/products",
    ([AsParameters] ProductQuery query, ProductService service, CancellationToken ct) =>
        service.ListAsync(query.StoreId, query.Page, query.Sort, query.Tenant, ct));
```

Tipin kendisi JSON gövdesi olarak okunmaz; her özelliği tek tek bağlanır. Özelliklerden biri karmaşık bir tipse, normal parametrelerde olduğu gibi o özellik gövdeden okunur.

## Özel bağlama: TryParse ve BindAsync

Kendi tipinizin rotadan ya da sorgudan bağlanmasını istiyorsanız ona statik bir `TryParse` verin. .NET 7'den beri bunun standart yolu `IParsable<T>` arayüzüdür:

```csharp
public readonly record struct Sku(string Value) : IParsable<Sku>
{
    public static bool TryParse(string? s, IFormatProvider? provider, out Sku result)
    {
        var valid = s is { Length: 8 } && s.All(char.IsAsciiLetterOrDigit);
        result = valid ? new Sku(s!.ToUpperInvariant()) : default;
        return valid;
    }

    public static Sku Parse(string s, IFormatProvider? provider) =>
        TryParse(s, provider, out var sku) ? sku : throw new FormatException($"Geçersiz SKU: {s}");
}

app.MapGet("/products/{sku}", (Sku sku) => $"Ürün {sku.Value}");
```

`TryParse` `false` dönerse istek uç noktaya hiç ulaşmaz ve `400` döner. Değer birden çok yerden (ör. başlık ve sorgu birlikte) okunacaksa tipe statik `BindAsync(HttpContext context)` metodu yazılır, ya da `IBindableFromHttpContext<T>` arayüzü uygulanır. `BindAsync`, `TryParse`'tan **önce** gelir: ikisi de varsa `TryParse` hiç çağrılmaz.

## Bağlamadan sonra: doğrulama

Bağlama, değerin **tipine** uyup uymadığına bakar: `int page` için `abc` gelirse istek `400` alır. Değerin **anlamı** (sayfa 0'dan büyük mü, ad boş mu) ise doğrulamanın işidir. .NET 10'dan önce minimal API'de yerleşik doğrulama yoktu; FluentValidation ya da elle yazılmış bir uç nokta filtresi gerekiyordu. .NET 10 ile DataAnnotations tabanlı doğrulama çerçevenin parçası oldu:

```csharp
builder.Services.AddValidation();   // .NET 10

app.MapGet("/products", ([Range(1, 1000)] int page = 1) => ...);
app.MapPost("/orders", (CreateOrder order) => ...);

public record CreateOrder(
    [Required, StringLength(32)] string Sku,
    [Range(1, 100)] int Quantity,
    Address ShippingAddress);              // iç içe nesneler de doğrulanır

public record Address([Required] string City, [RegularExpression("^[0-9]{5}$")] string PostalCode);
```

- Doğrulama bağlamadan **sonra**, uç nokta çalışmadan **önce** yapılır. Hata varsa uç nokta hiç çalışmaz; alan adlarıyla birlikte `400 ValidationProblemDetails` döner.
- Yalnızca gövde değil; rota, sorgu ve başlıktan gelen parametreler de doğrulanır.
- Birden çok alanı birlikte denetleyen kurallar için tip `IValidatableObject` uygulayabilir.
- Doğrulama kodu derleme anında bir kaynak üreteciyle (source generator) üretilir; yansıma kullanmaz ve Native AOT ile uyumludur.
- Tek bir uç noktada kapatmak için `.DisableValidation()` kullanılır.

Girdi doğrulamasının iş kurallarından ayrımı ve hata biçimi `ProblemDetails`, "ASP.NET Core ile Web API Tasarımı" dersinde anlatılıyor.

## Controller'lar farklı mı?

Controller'lardaki model bağlama aynı fikre dayanır ama ayrıntıları farklıdır. `[ApiController]` niteliği karmaşık tipleri gövdeden, basit tipleri rota ve sorgudan bağlar. Doğrulama hatasında da action çalışmadan otomatik `400 ProblemDetails` döner. Controller'lar karmaşık bir tipi sorgu dizgisinden de bağlayabilir (`[FromQuery] Filter filter`); minimal API'de bunun karşılığı `[AsParameters]`'tır.

## Mülakatta sorulur

- **"Rota kısıtı ile doğrulama arasındaki fark?"** Kısıt eşleşmeyi belirler; uymayan istek `404` alır. Doğrulama, eşleşmiş isteğin içeriğini denetler ve `400` döndürür.
- **"Parametrem neden hep `null` ya da varsayılan değerde?"** Parametre adı rota parametresiyle aynı mı, JSON alan adı özellik adıyla eşleşiyor mu, değer beklenen kaynakta (rota, sorgu, başlık, gövde) mı geliyor? Bağlama kaynağı sırasını kontrol edin.
- **"Minimal API'de aynı uç noktaya iki gövde parametresi verebilir miyim?"** Hayır; tek bir istek tipinde birleştirin.
- **"Kendi tipimi rotadan nasıl bağlarım?"** `IParsable<T>` (statik `TryParse`) ya da daha karmaşık durumlar için `BindAsync`.
- **"Minimal API'de doğrulama nasıl yapılır?"** .NET 10'da `AddValidation()` ve DataAnnotations; daha önce FluentValidation ya da uç nokta filtresi.

## Özet

- Yönlendirme isteği bir uç noktayla eşleştirir; aradaki ara katmanlar seçilen uç noktayı görür.
- Kısıtlar eşleşme içindir; uymayan istek `404` alır. Kullanıcıya hata göstermek istiyorsanız doğrulama kullanın.
- Rota önceliği tanımlama sırasına değil özgüllüğe bağlıdır.
- Bağlantıları dizgiyle değil, uç nokta adından `CreatedAtRoute` ya da `LinkGenerator` ile üretin.
- Bağlama kaynakları sırayla denenir: nitelik → özel tip → `BindAsync` → basit tip (rota, sonra sorgu) → servis → gövde.
- Uzun imzaları `[AsParameters]` ile toplayın; kendi tipleriniz için `IParsable<T>` uygulayın.
- Bağlama tipi, doğrulama anlamı denetler. .NET 10'da `AddValidation()` minimal API parametrelerini uç noktadan önce doğrular.
