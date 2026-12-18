---
title: Barındırma ve Yayına Alma
summary: Uygulama nasıl ayağa kalkar ve nasıl düzgün kapanır? Generic host, uygulama yaşam döngüsü, Kestrel ve ters vekil sunucu, yönlendirilmiş başlıklar, yayın modları ve Native AOT.
level: intermediate
---

Kod yerelde çalışıyor; peki üretimde kim başlatıyor, hangi portu dinliyor, önünde ne var, kapatılırken yarıda kalan istekler ne oluyor? Bu ders, "bende çalışıyordu" ile "üretimde sorunsuz çalışıyor" arasındaki konuları anlatır. Docker imajı, Kubernetes ve bulut servisleri DevOps yolundaki derslerde; burada uygulamanın kendi tarafına bakıyoruz.

## Generic host

ASP.NET Core uygulaması, .NET'in **generic host** altyapısı üzerinde çalışır. Host, her uygulamanın ihtiyaç duyduğu ortak hizmetleri tek yerde toplar:

- Dependency injection kapsayıcısı
- Yapılandırma ve ortam (`IHostEnvironment`)
- Loglama
- Uygulamanın başlatılması ve kapatılması (yaşam döngüsü)
- Arka plan servisleri (`IHostedService`)

`WebApplication.CreateBuilder`, bu host'un web için hazırlanmış hâlidir. HTTP sunucusu gerekmeyen bir kuyruk tüketicisi ya da zamanlanmış iş için aynı altyapı web olmadan kullanılır (`dotnet new worker`):

```csharp
var builder = Host.CreateApplicationBuilder(args);
builder.Services.AddHostedService<OutboxPublisher>();
builder.Build().Run();
```

Böylece web API ile worker servisi aynı DI, yapılandırma ve loglama kurallarını paylaşır.

## Yaşam döngüsü

`app.Run()` çağrıldığında sırasıyla şunlar olur:

1. Kayıtlı `IHostedService`'lerin `StartAsync` metotları, kayıt sırasıyla çalışır.
2. Kestrel portları dinlemeye başlar.
3. `IHostApplicationLifetime.ApplicationStarted` tetiklenir.

Kapanış sinyali geldiğinde (`Ctrl+C`, `SIGTERM`, `docker stop`, Kubernetes'in pod'u sonlandırması):

1. `ApplicationStopping` tetiklenir. Kestrel **yeni bağlantı almayı bırakır**, sürmekte olan isteklerin bitmesini bekler.
2. Hosted service'lerin `StopAsync` metotları **ters sırayla** çağrılır; `BackgroundService`'in `stoppingToken`'ı iptal edilir.
3. `ApplicationStopped` tetiklenir ve süreç sonlanır.

.NET 8 ile gelen `IHostedLifecycleService`, bu adımların öncesine ve sonrasına (`StartingAsync`, `StoppedAsync` gibi) kanca eklemeyi sağlar.

## Düzgün kapanma

Bütün bu kapanış adımlarının bir süre sınırı vardır: `HostOptions.ShutdownTimeout`, varsayılan 30 saniye. Süre dolarsa süreç, işler bitmemiş olsa da kapanır.

```csharp
builder.Services.Configure<HostOptions>(o => o.ShutdownTimeout = TimeSpan.FromSeconds(25));
```

Bu süre, dışarıdaki ortamın tanıdığı süreyle **uyumlu** olmalıdır:

- `docker stop` önce `SIGTERM` gönderir, varsayılan olarak **10 saniye** bekler, sonra `SIGKILL` ile süreci öldürür (`--time` ile değiştirilir).
- Kubernetes'te bu süre `terminationGracePeriodSeconds`'tır (varsayılan 30 saniye).

Host'un kapanış süresi dışarıdaki süreden uzunsa, uygulama düzgün kapanmayı bitiremeden öldürülür. Pratik kurallar:

- Arka plan işleri `stoppingToken`'ı dinlemeli ve **elindeki birimi bitirip yenisini almamalıdır**. Yarıda bırakılan iş, tekrar çalıştırıldığında sorun çıkarmayacak (idempotent) şekilde tasarlanmalıdır.
- Uzun süren işler istek içinde değil, kalıcı bir kuyrukta yapılmalıdır. Kapanış sırasında kaybolmaz, başka bir örnek devralır.

## Kestrel ve portlar

Kestrel, ASP.NET Core'un çapraz platform, yüksek performanslı HTTP sunucusudur. Her ASP.NET Core uygulamasında varsayılan olarak o çalışır.

Hangi adres ve portun dinleneceği yapılandırmadan gelir. Yaygın yollar:

```bash
ASPNETCORE_HTTP_PORTS=8080             # .NET 8: yalnızca port, bütün arayüzlerde
ASPNETCORE_URLS=http://+:5000          # tam adres
dotnet run --urls "http://localhost:5050"
```

Ya da `appsettings.json`'da `Kestrel:Endpoints` bölümüyle, sertifika ayarları dahil.

.NET 8'den beri resmî container imajları varsayılan olarak **8080** portunu dinler (önceden 80). Bunun nedeni imajların root olmayan kullanıcıyla çalışmasıdır: Linux'ta 1024'ün altındaki portları dinlemek yetki gerektirir.

Kestrel'in güvenlik sınırları da vardır. Örneğin istek gövdesi varsayılan olarak yaklaşık 28,6 MB ile sınırlıdır (`MaxRequestBodySize` = 30.000.000 bayt). Büyük dosya yükleyen bir uç nokta, sınırı yalnızca kendisi için yükseltmelidir (`[RequestSizeLimit]` ya da `IHttpMaxRequestBodySizeFeature`).

## Ters vekil sunucu ve yönlendirilmiş başlıklar

Üretimde Kestrel genellikle bir **ters vekil sunucunun** (reverse proxy) arkasında çalışır: Nginx, YARP, bir bulut yük dengeleyicisi ya da Kubernetes ingress. Vekil sunucu TLS'i sonlandırır, yükü dağıtır, bazen önbellek ve sıkıştırma yapar.

Bunun bir yan etkisi vardır. Uygulamaya gelen istek artık **vekil sunucudan** gelir:

- `HttpContext.Connection.RemoteIpAddress` her zaman vekilin adresidir. Hız sınırlama ve loglama yanlış IP'yle çalışır.
- `Request.Scheme`, istemci HTTPS kullansa bile `http`'dir. `UseHttpsRedirection` sonsuz yönlendirme döngüsüne girebilir; üretilen bağlantılar `http://` ile başlar.

Vekil sunucu asıl bilgiyi `X-Forwarded-For` (istemci IP'si) ve `X-Forwarded-Proto` (asıl şema) başlıklarında iletir. Uygulamanın bunları okuması gerekir:

```csharp
builder.Services.Configure<ForwardedHeadersOptions>(o =>
{
    o.ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto;
    o.KnownProxies.Add(IPAddress.Parse("10.0.0.10"));   // yalnızca güvendiğiniz vekil
});

var app = builder.Build();
app.UseForwardedHeaders();   // hattın en başında, diğer ara katmanlardan önce
```

**Güvenlik notu:** Bu başlıklar istemci tarafından da gönderilebilir. Yalnızca güvendiğiniz vekil sunuculardan gelen başlıklara inanılmalıdır; bu yüzden varsayılan olarak yalnızca yerel ağdaki (loopback) vekile güvenilir. Herkese güvenmek, saldırganın IP'sini istediği gibi göstermesine izin verir.

Container'da çalışırken `ASPNETCORE_FORWARDEDHEADERS_ENABLED=true` ortam değişkeni aynı ara katmanı kod yazmadan açar. Ama bu ayar bütün vekillere güvenir; yalnızca uygulamaya vekil dışından erişilemeyen ortamlarda kullanın.

Windows'ta IIS, ASP.NET Core Module aracılığıyla ters vekil olur. Varsayılan olarak uygulama IIS işçi sürecinin **içinde** (in-process) çalışır, ki bu daha hızlıdır. İsteğe bağlı olarak ayrı bir Kestrel sürecine (out-of-process) yönlendirme de yapılabilir.

## Yayın modları

`dotnet publish` aynı kodu farklı biçimlerde paketleyebilir:

| Mod | Ne üretir | Ne zaman |
| --- | --- | --- |
| Framework'e bağımlı (varsayılan) | Yalnızca uygulamanın DLL'leri; hedefte .NET çalışma zamanı kurulu olmalı | Resmî `aspnet` container imajı, App Service |
| Kendi içinde (`--self-contained`) | Çalışma zamanı dahil; .NET kurulu olmayan makinede çalışır | Sunucuya .NET kuramadığınızda |
| Tek dosya (`-p:PublishSingleFile=true`) | Tek bir çalıştırılabilir dosya | Dağıtımı kolay araçlar |
| ReadyToRun (`-p:PublishReadyToRun=true`) | Önceden derlenmiş kod; JIT işi azalır | Açılış süresi önemli olduğunda |
| Native AOT (`-p:PublishAot=true`) | JIT'siz, doğrudan makine kodu | Çok hızlı açılış ve düşük bellek: serverless, çok sayıda küçük servis |

### Native AOT'un bedeli

Native AOT, açılış süresini milisaniyelere ve bellek kullanımını belirgin biçimde düşürür. Ama çalışma anında kod üretimi olmadığı için kısıtları vardır:

- Kullanılmayan kod derlemede kırpılır (trimming). Çalışma anında yansımayla (reflection) bulunan tipler kırpılmış olabilir.
- `System.Text.Json` için kaynak üretimi gerekir: `JsonSerializerContext` tanımlanır ve `builder.Services.ConfigureHttpJsonOptions(o => o.SerializerOptions.TypeInfoResolverChain.Insert(0, AppJsonContext.Default))` ile kaydedilir.
- Minimal API, gRPC ve worker servisleri desteklenir. **Controller'lar (MVC) desteklenmez.**
- Bazı kütüphaneler (ör. EF Core'un bazı özellikleri) henüz tam uyumlu değildir.

Derleyicinin trimming ve AOT uyarıları ciddiye alınmalıdır: uyarı varsa uygulama yayında çalışma anında hata verebilir. Başlangıç için `dotnet new webapiaot` şablonu ve `WebApplication.CreateSlimBuilder` kullanılır.

## Uygulama nerede çalışır?

- **Container:** Bugün en yaygın yol. Ayrıntısı "Docker ile Konteynerler" ve "Kubernetes Temelleri" derslerinde.
- **Linux sunucuda servis:** `systemd` birimi olarak çalıştırılır; `builder.Services.AddSystemd()` başlama ve kapanma bildirimlerini `systemd` ile eşler. Önüne genellikle Nginx konur.
- **Windows Service:** `builder.Services.AddWindowsService()` ile.
- **IIS:** Windows sunucularda, ASP.NET Core Hosting Bundle kurularak.
- **PaaS:** Azure App Service, AWS Elastic Beanstalk gibi yönetilen ortamlar. Ayrıntısı ".NET Geliştiricisi için Bulut" dersinde.

## Mülakatta sorulur

- **"Kubernetes pod'u kapatırken uygulamanız ne yapar?"** `SIGTERM` alır, yeni istek kabul etmeyi bırakır, süren istekleri ve arka plan işlerini `ShutdownTimeout` içinde bitirir. Bu süre `terminationGracePeriodSeconds`'tan kısa olmalıdır.
- **"Uygulama bir yük dengeleyicinin arkasında; loglarda bütün istemci IP'leri aynı görünüyor. Neden?"** Bağlantı vekil sunucudan geliyor. Forwarded Headers ara katmanı, güvenilen vekil tanımlanarak açılmalıdır.
- **"Framework'e bağımlı ile kendi içinde yayın farkı?"** İlki hedefte .NET çalışma zamanının kurulu olmasını bekler ve küçüktür. İkincisi çalışma zamanını da taşır.
- **"Native AOT'u her projede kullanmalı mıyız?"** Hayır. Açılış süresi ve bellek kritikse (serverless, yoğun ölçekleme) değerlidir. Bedeli yansıma kısıtları, kütüphane uyumluluğu ve controller desteğinin olmamasıdır.
- **"Generic host ne sağlar?"** DI, yapılandırma, loglama ve yaşam döngüsünü web olsun olmasın her uygulama için aynı biçimde sağlar.

## Özet

- ASP.NET Core, generic host üzerinde çalışır. Web olmayan servisler de aynı altyapıyı kullanır.
- Kapanışta yeni istek alınmaz, süren işler `ShutdownTimeout` içinde bitirilir. Bu süre Docker ve Kubernetes'in bekleme süresiyle uyumlu olmalıdır.
- Kestrel portu yapılandırmadan alır. .NET 8 container imajları 8080'i dinler.
- Ters vekil sunucunun arkasında `UseForwardedHeaders` gerekir ve yalnızca güvenilen vekillere inanılmalıdır.
- Yayın modunu ortama göre seçin. Native AOT hızlı açılış sağlar ama yansıma ve kütüphane kısıtları getirir.
