---
title: Routing, Model Binding and Validation
summary: Which endpoint does an HTTP request go to, where do the parameters get their values, and when are they validated? Route templates and constraints, route precedence, link generation, the order of binding sources, AsParameters, custom binding and the built-in validation in .NET 10.
---

Writing an endpoint in a minimal API is easy. The trouble starts when something doesn't work as expected: why did the request return `404`, why did the parameter come in as `null`, why was there a `400`? Knowing the three mechanisms in this lesson lets you answer these questions by rule rather than by guesswork:

- **Routing**: decides which endpoint a request goes to.
- **Model binding**: fills the endpoint's parameters from parts of the request.
- **Validation**: checks, before the endpoint runs, whether the bound values follow the rules.

## Endpoint routing

In ASP.NET Core, routing works in two steps. First, the routing middleware **matches** the request to an endpoint. Then, after the middleware in between has run, the endpoint is **executed**. The middleware in between can see the selected endpoint. That's why authentication and authorization can answer the question "does this endpoint require `RequireAuthorization`?"

`WebApplication` adds `UseRouting` and `UseEndpoints` for you. You don't need to write these two calls, which you'll see in older templates, today.

## Route templates and constraints

```csharp
app.MapGet("/products", ListProducts);                       // literal segment
app.MapGet("/products/{id:int}", GetProduct);                 // parameter + type constraint
app.MapGet("/products/{slug:regex(^[a-z0-9-]+$)}", BySlug);   // regular expression constraint
app.MapGet("/reports/{year:int:min(2000)}/{month:range(1,12)?}", Report);  // optional
app.MapGet("/files/{**path}", ServeFile);                     // catch-all
```

| Syntax | Meaning |
| --- | --- |
| `{id}` | Captures one path segment |
| `{id?}` | Optional parameter |
| `{page=1}` | Default value |
| `{id:int}`, `{id:guid}`, `{on:bool}` | Type constraint |
| `{name:minlength(3)}`, `{n:range(1,10)}` | Value constraint |
| `{**path}` | Captures the whole rest of the path; `/` characters are left unencoded |

Constraints are for **matching**, not for validation. A request to `/products/abc` doesn't match the `{id:int}` template, and if there's no other endpoint, it returns `404`, not `400`. If you want to report a rule like "the id must be a number" to the user, remove the constraint and do the validation in the endpoint.

## Route precedence

More than one template can match the same request. ASP.NET Core doesn't look at the order of definition but at **specificity**. Roughly, the more specific one wins:

1. Literal segment (`/products/new`)
2. Constrained parameter (`/products/{id:int}`)
3. Unconstrained parameter (`/products/{slug}`)
4. Catch-all (`/products/{**rest}`)

So it doesn't matter in which order you define `/products/new` and `/products/{id}`; `/products/new` always goes to the literal segment. If two templates are equally specific and both match the request, an `AmbiguousMatchException` is thrown at runtime. That usually means the same route has been defined twice by mistake.

## Generating links

Building URLs by concatenating strings breaks silently when a route changes. Give the endpoint a name and generate the link from the name:

```csharp
app.MapGet("/orders/{id:guid}", GetOrder).WithName("GetOrder");

app.MapPost("/orders", (CreateOrder request) =>
{
    var order = Order.Create(request);
    // Location header: /orders/3f2c…
    return TypedResults.CreatedAtRoute(order, "GetOrder", new { id = order.Id });
});
```

`LinkGenerator` does the same job outside an endpoint too (for example, in an email service): `links.GetPathByName("GetOrder", new { id })`.

## Binding sources and their order

For each parameter, a minimal API tries the following sources **in order** and uses **the first one that applies**. If binding fails in that source, it doesn't move on to another one. If the parameter isn't optional, the request is rejected with `400`.

1. **An explicit attribute:** `[FromRoute]`, `[FromQuery]`, `[FromHeader]`, `[FromBody]`, `[FromForm]`, `[FromServices]`, `[FromKeyedServices]` (.NET 8)
2. **Well-known special types:** `HttpContext`, `HttpRequest`, `HttpResponse`, `CancellationToken`, `ClaimsPrincipal`, `IFormFile`, `IFormCollection`, `Stream`
3. If the type has a static **`BindAsync`** method, that runs.
4. **Simple types** (`string`, or types with a static `TryParse` method: `int`, `Guid`, `DateOnly`…): **from the route** if the name matches a route parameter, otherwise **from the query string**.
5. Arrays of simple types (`int[]`, `string[]`): from the query string for requests without a body (such as GET) (`?tag=a&tag=b`).
6. If it's a **service** type registered in the DI container, from the container.
7. If none of these apply, **from the body**, as JSON.

```csharp
app.MapGet("/stores/{storeId:int}/products",
    (int storeId,                     // 4: the route has a parameter with the same name → from the route
     int page,                        // 4: not in the route → from the query (?page=2); 400 if missing
     string? sort,                    // 4: from the query; optional because it can be null
     [FromHeader(Name = "X-Tenant")] string tenant,   // 1: from a header
     ProductService service,          // 6: from DI
     CancellationToken ct)            // 2: the request's cancellation token
    => service.ListAsync(storeId, page, sort, tenant, ct));
```

Common situations:

- **Optional parameter:** A nullable type (`int?`, `string?`) or a default value (`int page = 1`). If neither applies and no value arrives, the result is `400`.
- **One body per endpoint:** Only one parameter can be bound from the JSON body. Gather multiple values into a single request type.
- **Form data (.NET 8):** `[FromForm]` and `IFormFile` are now supported in minimal APIs. Endpoints that bind forms require **antiforgery** validation by default. For an API called from outside a browser, you deliberately turn this off with `.DisableAntiforgery()`.
- **Reading the body yourself:** If you take `HttpRequest` or `Stream` as a parameter, the framework doesn't read the body. This is the route for processing large uploads as a stream.

## AsParameters: gathering long signatures

When the parameter list gets long, it can be gathered into a type with `[AsParameters]`. Each property of the type is bound separately, following the rules above:

```csharp
public record struct ProductQuery(
    int StoreId,                                              // from the route
    int Page = 1,                                             // from the query, with a default
    string? Sort = null,                                      // from the query
    [FromHeader(Name = "X-Tenant")] string? Tenant = null);   // from a header

app.MapGet("/stores/{storeId:int}/products",
    ([AsParameters] ProductQuery query, ProductService service, CancellationToken ct) =>
        service.ListAsync(query.StoreId, query.Page, query.Sort, query.Tenant, ct));
```

The type itself isn't read as a JSON body; each of its properties is bound one by one. If one of the properties is a complex type, that property is read from the body, just as with an ordinary parameter.

## Custom binding: TryParse and BindAsync

If you want your own type to be bound from the route or the query, give it a static `TryParse`. Since .NET 7, the standard way to do this is the `IParsable<T>` interface:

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
        TryParse(s, provider, out var sku) ? sku : throw new FormatException($"Invalid SKU: {s}");
}

app.MapGet("/products/{sku}", (Sku sku) => $"Product {sku.Value}");
```

If `TryParse` returns `false`, the request never reaches the endpoint and gets a `400`. If the value has to be read from several places (for example, a header and the query together), you write a static `BindAsync(HttpContext context)` method on the type, or implement the `IBindableFromHttpContext<T>` interface. `BindAsync` comes **before** `TryParse`: if both exist, `TryParse` is never called.

## After binding: validation

Binding checks whether a value fits the **type**: if `abc` arrives for `int page`, the request gets a `400`. Whether the value makes **sense** (is the page greater than 0, is the name empty) is the job of validation. Before .NET 10, minimal APIs had no built-in validation; you needed FluentValidation or a hand-written endpoint filter. With .NET 10, validation based on DataAnnotations became part of the framework:

```csharp
builder.Services.AddValidation();   // .NET 10

app.MapGet("/products", ([Range(1, 1000)] int page = 1) => ...);
app.MapPost("/orders", (CreateOrder order) => ...);

public record CreateOrder(
    [Required, StringLength(32)] string Sku,
    [Range(1, 100)] int Quantity,
    Address ShippingAddress);              // nested objects are validated too

public record Address([Required] string City, [RegularExpression("^[0-9]{5}$")] string PostalCode);
```

- Validation happens **after** binding and **before** the endpoint runs. If there's an error, the endpoint never runs; a `400 ValidationProblemDetails` is returned, with the field names.
- Not just the body: parameters from the route, the query and headers are validated too.
- For rules that check several fields together, the type can implement `IValidatableObject`.
- The validation code is generated at compile time by a source generator; it doesn't use reflection and is compatible with Native AOT.
- To turn it off for a single endpoint, use `.DisableValidation()`.

How input validation differs from business rules, and the `ProblemDetails` error format, are covered in the "Web API Design with ASP.NET Core" lesson.

## Are controllers different?

Model binding in controllers is based on the same idea, but the details differ. The `[ApiController]` attribute binds complex types from the body and simple types from the route and the query. On a validation error, it also returns an automatic `400 ProblemDetails` without running the action. Controllers can also bind a complex type from the query string (`[FromQuery] Filter filter`); in a minimal API, the equivalent is `[AsParameters]`.

## Asked in interviews

- **"What's the difference between a route constraint and validation?"** A constraint decides matching; a request that doesn't fit gets `404`. Validation checks the content of a request that has matched, and returns `400`.
- **"Why is my parameter always `null` or at its default value?"** Does the parameter name match the route parameter, does the JSON field name match the property name, is the value arriving in the expected source (route, query, header, body)? Check the order of binding sources.
- **"Can I give the same minimal API endpoint two body parameters?"** No; combine them into a single request type.
- **"How do I bind my own type from the route?"** `IParsable<T>` (a static `TryParse`), or `BindAsync` for more complex cases.
- **"How is validation done in a minimal API?"** In .NET 10, with `AddValidation()` and DataAnnotations; before that, with FluentValidation or an endpoint filter.

## Summary

- Routing matches the request to an endpoint; the middleware in between sees the selected endpoint.
- Constraints are for matching; a request that doesn't fit gets `404`. If you want to show the user an error, use validation.
- Route precedence depends on specificity, not on the order of definition.
- Generate links from the endpoint name with `CreatedAtRoute` or `LinkGenerator`, not with strings.
- Binding sources are tried in order: attribute → special type → `BindAsync` → simple type (route, then query) → service → body.
- Gather long signatures with `[AsParameters]`; implement `IParsable<T>` for your own types.
- Binding checks the type, validation checks the meaning. In .NET 10, `AddValidation()` validates minimal API parameters before the endpoint runs.
