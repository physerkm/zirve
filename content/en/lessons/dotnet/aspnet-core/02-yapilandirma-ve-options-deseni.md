---
title: Configuration and the Options Pattern
summary: Where do settings come from, which one overrides which, and where do secrets live? Configuration sources, environments, the difference between IOptions, IOptionsSnapshot and IOptionsMonitor, named options and validation at startup.
---

A connection string, an external service address, a feature flag: every application needs values that change from one environment to another. A configuration question in an interview looks simple, but what's really being measured is this: **does a wrong setting silently cause wrong behavior in production, or does the application refuse to start at all?** The second is always preferable.

## Configuration sources and layers

ASP.NET Core configuration is made up of key-value pairs read from several **providers**. By default, `WebApplication.CreateBuilder` adds the following sources in this order. **A source added later overrides the earlier ones:**

1. `appsettings.json`
2. `appsettings.{Environment}.json` (for example, `appsettings.Production.json`)
3. User secrets (only in the `Development` environment)
4. Environment variables
5. Command-line arguments

This order is deliberate: the files in the repository carry the defaults, and the deployment environment overrides them with environment variables. The same Docker image runs unchanged in every environment; only the values supplied from outside change.

Hierarchy is expressed in keys with `:`. Nested structure in JSON is flattened:

```json
{ "Smtp": { "Host": "localhost", "Port": 25 }, "Hosts": ["a", "b"] }
```

| Key | Value |
| --- | --- |
| `Smtp:Host` | `localhost` |
| `Smtp:Port` | `25` |
| `Hosts:0`, `Hosts:1` | `a`, `b` |

- Keys are **case-insensitive**: `smtp:host` and `Smtp:Host` are the same key.
- Because `:` can't be used in environment variables on every operating system, you write `__` (two underscores) instead: `Smtp__Port=587` overrides the `Smtp:Port` key.
- All values are really strings; conversion to a type happens during binding.

## Environments

The `ASPNETCORE_ENVIRONMENT` (or `DOTNET_ENVIRONMENT`) variable determines which environment the application runs in. **If neither is set, the environment is treated as `Production`.** That's a safe default: development features such as the detailed error page aren't switched on in production by accident.

```csharp
if (app.Environment.IsDevelopment())
{
    app.MapOpenApi();
}
```

Locally, the environment is usually set by `Properties/launchSettings.json`. That file is only for `dotnet run` and the IDE; it has no effect on the deployed application.

Instead of branching on the environment with an `if` in code, differentiate with **settings** wherever you can. A rule like "use a fake email service in development" is easier to test and change as a setting value (`Email:Provider = "Fake"`) than as an `if (IsDevelopment())`.

## Secrets

Passwords, API keys and connection strings **must not go into the repository**. A secret that has been committed once stays in the history even after it's deleted, and has to be changed.

| Environment | Where it lives |
| --- | --- |
| Development | User secrets: `dotnet user-secrets set "Smtp:Password" "..."`. The value is stored outside the project folder, in the user profile. It isn't encrypted; it only keeps the value out of the repository. |
| Container / Kubernetes | An environment variable, or a secret mounted as a file (`AddKeyPerFile`) |
| Cloud | A secret store such as Azure Key Vault or AWS Secrets Manager; where possible, a managed identity instead of a password |

## The Options pattern: typed settings

Reading with string keys such as `IConfiguration["Smtp:Port"]` is prone to typos and needs a type conversion every time. The Options pattern binds a configuration section to a typed class:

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

Two silent behaviors of the binder come up often in interviews:

- A property that's **missing** from the configuration keeps its default value in the class. If you make a typo in JSON such as `"Prot": 25`, `Port` silently stays at `587`.
- A key with no matching property in the class is also silently **ignored**. To turn this into an error: `.BindConfiguration(SmtpOptions.Section, o => o.ErrorOnUnknownConfiguration = true)`.

## IOptions, IOptionsSnapshot, IOptionsMonitor

All three interfaces give you the same setting. The difference lies in **when the value is computed** and **which services can use it**:

| | `IOptions<T>` | `IOptionsSnapshot<T>` | `IOptionsMonitor<T>` |
| --- | --- | --- | --- |
| Lifetime | Singleton | Scoped | Singleton |
| Value | Computed once on first access, never changes | Recomputed for every request (scope) | `CurrentValue` always gives the current value |
| When the file changes | Doesn't see it | Sees it on the next request | Sees it immediately; notifies you through `OnChange` |
| Injected into a singleton service | Fine | **Not allowed** (captive dependency) | Fine |
| Named options | No | `Get(name)` | `Get(name)` |

`appsettings.json` is added with `reloadOnChange: true` by default. So when the file changes, `IConfiguration` is updated, but code that uses `IOptions<T>` doesn't see it.

A practical rule:

- If the setting won't change while the application is running, **`IOptions<T>`**. That's most cases.
- If you need the current value per request and the service is scoped or transient, **`IOptionsSnapshot<T>`**.
- If a singleton service has to see changes (for example, a background job), **`IOptionsMonitor<T>`**.

Injecting `IOptionsSnapshot<T>` into a singleton service traps a scoped service inside a singleton. In the development environment, scope validation catches this at startup with an `InvalidOperationException`.

## Named options

When you need several configurations of the same type (for example, two different payment providers), options are registered by name:

```csharp
builder.Services.Configure<PaymentOptions>("Stripe", builder.Configuration.GetSection("Payments:Stripe"));
builder.Services.Configure<PaymentOptions>("Iyzico", builder.Configuration.GetSection("Payments:Iyzico"));

public sealed class PaymentGateway(IOptionsMonitor<PaymentOptions> options)
{
    public PaymentOptions For(string provider) => options.Get(provider);
}
```

## Validation: don't start with bad settings

A setting error that isn't validated only shows up on the first request that uses that setting, perhaps hours later. `ValidateOnStart()` runs validation **while the application starts**; with a bad setting the application never comes up, and the deployment fails straight away. In a Kubernetes rolling update, the new pod never becomes ready, so the old version keeps serving traffic.

Ways to validate:

```csharp
builder.Services.AddOptions<SmtpOptions>()
    .BindConfiguration(SmtpOptions.Section)
    .ValidateDataAnnotations()                                        // attributes
    .Validate(o => Uri.CheckHostName(o.Host) != UriHostNameType.Unknown,
              "Host is not a valid server name.")                       // a single rule
    .ValidateOnStart();
```

For more extensive rules, you write a class that implements `IValidateOptions<T>`. The source generator introduced in .NET 8 generates DataAnnotations validation at compile time; it doesn't use reflection and is compatible with Native AOT:

```csharp
[OptionsValidator]
public partial class SmtpOptionsValidator : IValidateOptions<SmtpOptions> { }

builder.Services.AddSingleton<IValidateOptions<SmtpOptions>, SmtpOptionsValidator>();
```

In the same way, since .NET 8 configuration binding itself can be done by a source generator: `<EnableConfigurationBindingGenerator>true</EnableConfigurationBindingGenerator>`. It's switched on automatically when publishing with Native AOT.

## Asked in interviews

- **"If the same key is in both `appsettings.json` and an environment variable, which one wins?"** The environment variable; a source added later overrides the earlier one. The command line overrides both.
- **"How do I override a nested setting with an environment variable?"** By using `__` instead of `:`: `ConnectionStrings__Default`.
- **"What's the difference between `IOptions` and `IOptionsMonitor`?"** `IOptions` reads the value once and never changes it. `IOptionsMonitor` is a singleton, always gives the current value, and notifies you of changes.
- **"A singleton service needs the current setting; can I use `IOptionsSnapshot`?"** No; it's scoped. Use `IOptionsMonitor`.
- **"How do you catch a missing or wrong setting early?"** With options validation and `ValidateOnStart()`. The application never starts with a bad setting.

## Summary

- Configuration is layered: JSON files → environment-specific JSON → user secrets → environment variables → command line. Each overrides the previous one.
- Keys are case-insensitive; in environment variables, write `__` instead of `:`.
- If no environment is set, it's treated as `Production`.
- Secrets don't go into the repository: user secrets in development, environment variables or a secret store in production.
- Bind settings to typed classes with the Options pattern. The binder silently passes over typos; add validation.
- `IOptions` for settings that don't change, `IOptionsSnapshot` for the current value per request, `IOptionsMonitor` for the current value in a singleton.
- With `ValidateOnStart()`, a bad setting is caught while the application starts.
