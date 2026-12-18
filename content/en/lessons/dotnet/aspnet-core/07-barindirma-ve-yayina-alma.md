---
title: Hosting and Deployment
summary: How does an application start up, and how does it shut down cleanly? The generic host, the application lifecycle, Kestrel and reverse proxies, forwarded headers, publishing modes and Native AOT.
---

The code runs locally; but in production, who starts it, which port does it listen on, what sits in front of it, and what happens to requests in progress when it's shut down? This lesson covers the topics between "it worked on my machine" and "it runs smoothly in production". Docker images, Kubernetes and cloud services are in the lessons of the DevOps track; here we look at the application's own side.

## The generic host

An ASP.NET Core application runs on .NET's **generic host** infrastructure. The host gathers in one place the common services every application needs:

- The dependency injection container
- Configuration and the environment (`IHostEnvironment`)
- Logging
- Starting and stopping the application (the lifecycle)
- Background services (`IHostedService`)

`WebApplication.CreateBuilder` is this host, prepared for the web. For a queue consumer or a scheduled job that doesn't need an HTTP server, the same infrastructure is used without the web (`dotnet new worker`):

```csharp
var builder = Host.CreateApplicationBuilder(args);
builder.Services.AddHostedService<OutboxPublisher>();
builder.Build().Run();
```

That way the web API and the worker service share the same DI, configuration and logging rules.

## The lifecycle

When `app.Run()` is called, the following happens in order:

1. The `StartAsync` methods of the registered `IHostedService`s run, in registration order.
2. Kestrel starts listening on its ports.
3. `IHostApplicationLifetime.ApplicationStarted` fires.

When a shutdown signal arrives (`Ctrl+C`, `SIGTERM`, `docker stop`, Kubernetes terminating the pod):

1. `ApplicationStopping` fires. Kestrel **stops accepting new connections** and waits for requests in progress to finish.
2. The hosted services' `StopAsync` methods are called **in reverse order**; the `stoppingToken` of each `BackgroundService` is cancelled.
3. `ApplicationStopped` fires and the process ends.

`IHostedLifecycleService`, introduced in .NET 8, lets you add hooks before and after these steps (such as `StartingAsync` and `StoppedAsync`).

## Graceful shutdown

All of these shutdown steps have a time limit: `HostOptions.ShutdownTimeout`, 30 seconds by default. If it runs out, the process shuts down even if the work isn't finished.

```csharp
builder.Services.Configure<HostOptions>(o => o.ShutdownTimeout = TimeSpan.FromSeconds(25));
```

This time must be **consistent** with the time the outside environment allows:

- `docker stop` first sends `SIGTERM`, waits **10 seconds** by default, then kills the process with `SIGKILL` (changed with `--time`).
- In Kubernetes, this time is `terminationGracePeriodSeconds` (30 seconds by default).

If the host's shutdown time is longer than the outside time, the application is killed before it can finish shutting down cleanly. Practical rules:

- Background jobs should listen to `stoppingToken`, and **finish the unit in hand without taking a new one**. Work left half-done should be designed so that running it again causes no problems (idempotent).
- Long-running work should be done in a durable queue, not inside a request. It isn't lost during shutdown; another instance takes it over.

## Kestrel and ports

Kestrel is ASP.NET Core's cross-platform, high-performance HTTP server. It runs by default in every ASP.NET Core application.

Which address and port to listen on comes from configuration. Common ways:

```bash
ASPNETCORE_HTTP_PORTS=8080             # .NET 8: port only, on all interfaces
ASPNETCORE_URLS=http://+:5000          # a full address
dotnet run --urls "http://localhost:5050"
```

Or with the `Kestrel:Endpoints` section in `appsettings.json`, certificate settings included.

Since .NET 8, the official container images listen on port **8080** by default (previously 80). The reason is that the images run as a non-root user: on Linux, listening on ports below 1024 requires privileges.

Kestrel also has security limits. For example, the request body is limited to about 28.6 MB by default (`MaxRequestBodySize` = 30,000,000 bytes). An endpoint that uploads large files should raise the limit only for itself (`[RequestSizeLimit]` or `IHttpMaxRequestBodySizeFeature`).

## Reverse proxies and forwarded headers

In production, Kestrel usually runs behind a **reverse proxy**: Nginx, YARP, a cloud load balancer or a Kubernetes ingress. The proxy terminates TLS, distributes the load, and sometimes does caching and compression.

This has a side effect. The request reaching the application now comes **from the proxy**:

- `HttpContext.Connection.RemoteIpAddress` is always the proxy's address. Rate limiting and logging work with the wrong IP.
- `Request.Scheme` is `http` even if the client uses HTTPS. `UseHttpsRedirection` can fall into an infinite redirect loop; generated links start with `http://`.

The proxy passes on the real information in the `X-Forwarded-For` (client IP) and `X-Forwarded-Proto` (original scheme) headers. The application has to read them:

```csharp
builder.Services.Configure<ForwardedHeadersOptions>(o =>
{
    o.ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto;
    o.KnownProxies.Add(IPAddress.Parse("10.0.0.10"));   // only a proxy you trust
});

var app = builder.Build();
app.UseForwardedHeaders();   // at the very start of the pipeline, before other middleware
```

**Security note:** These headers can be sent by the client too. Only headers coming from proxies you trust should be believed; that's why, by default, only a proxy on the local loopback is trusted. Trusting everyone lets an attacker present whatever IP they like.

When running in a container, the `ASPNETCORE_FORWARDEDHEADERS_ENABLED=true` environment variable turns on the same middleware without writing code. But this setting trusts every proxy; use it only in environments where the application can't be reached except through the proxy.

On Windows, IIS acts as the reverse proxy through the ASP.NET Core Module. By default, the application runs **inside** the IIS worker process (in-process), which is faster. Optionally, requests can be forwarded to a separate Kestrel process (out-of-process).

## Publishing modes

`dotnet publish` can package the same code in different forms:

| Mode | What it produces | When |
| --- | --- | --- |
| Framework-dependent (default) | Only the application's DLLs; the .NET runtime must be installed on the target | The official `aspnet` container image, App Service |
| Self-contained (`--self-contained`) | Includes the runtime; runs on a machine without .NET installed | When you can't install .NET on the server |
| Single file (`-p:PublishSingleFile=true`) | A single executable file | Tools that should be easy to distribute |
| ReadyToRun (`-p:PublishReadyToRun=true`) | Precompiled code; less work for the JIT | When startup time matters |
| Native AOT (`-p:PublishAot=true`) | Machine code directly, with no JIT | Very fast startup and low memory: serverless, many small services |

### The cost of Native AOT

Native AOT brings startup time down to milliseconds and memory use down noticeably. But because there's no code generation at runtime, it has restrictions:

- Unused code is removed at build time (trimming). Types discovered at runtime through reflection may have been trimmed away.
- `System.Text.Json` needs source generation: a `JsonSerializerContext` is defined and registered with `builder.Services.ConfigureHttpJsonOptions(o => o.SerializerOptions.TypeInfoResolverChain.Insert(0, AppJsonContext.Default))`.
- Minimal APIs, gRPC and worker services are supported. **Controllers (MVC) are not supported.**
- Some libraries (for example, some EF Core features) aren't fully compatible yet.

The compiler's trimming and AOT warnings should be taken seriously: if there are warnings, the published application can fail at runtime. To get started, use the `dotnet new webapiaot` template and `WebApplication.CreateSlimBuilder`.

## Where does the application run?

- **Container:** The most common route today. The details are in the "Containers with Docker" and "Kubernetes Fundamentals" lessons.
- **A service on a Linux server:** It runs as a `systemd` unit; `builder.Services.AddSystemd()` matches start and stop notifications with `systemd`. Nginx is usually put in front of it.
- **Windows Service:** With `builder.Services.AddWindowsService()`.
- **IIS:** On Windows servers, by installing the ASP.NET Core Hosting Bundle.
- **PaaS:** Managed environments such as Azure App Service and AWS Elastic Beanstalk. The details are in the "Cloud for .NET Developers" lesson.

## Asked in interviews

- **"What does your application do when Kubernetes shuts down the pod?"** It receives `SIGTERM`, stops accepting new requests, and finishes requests in progress and background jobs within `ShutdownTimeout`. That time must be shorter than `terminationGracePeriodSeconds`.
- **"The application is behind a load balancer; all client IPs look the same in the logs. Why?"** The connection comes from the proxy. The Forwarded Headers middleware should be turned on, with the trusted proxy defined.
- **"What's the difference between framework-dependent and self-contained publishing?"** The first expects the .NET runtime to be installed on the target and is small. The second carries the runtime with it.
- **"Should we use Native AOT in every project?"** No. It's valuable when startup time and memory are critical (serverless, heavy scaling). The cost is reflection restrictions, library compatibility and no support for controllers.
- **"What does the generic host provide?"** DI, configuration, logging and the lifecycle, in the same way for every application, web or not.

## Summary

- ASP.NET Core runs on the generic host. Non-web services use the same infrastructure.
- On shutdown, no new requests are accepted, and work in progress is finished within `ShutdownTimeout`. This time must be consistent with how long Docker and Kubernetes wait.
- Kestrel takes its port from configuration. .NET 8 container images listen on 8080.
- Behind a reverse proxy, `UseForwardedHeaders` is needed, and only trusted proxies should be believed.
- Choose the publishing mode for the environment. Native AOT gives fast startup but brings reflection and library restrictions.
