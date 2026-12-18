---
title: Exceptions and Resource Management
summary: When should you throw an error, and when should you return one? try/catch/finally, throw versus throw ex, exception filters, custom exceptions, IDisposable and using, and exceptions in async code.
---

With exception questions, the interviewer is checking whether you think about failure cases systematically. "Wrap all the code in `try/catch`" is the wrong answer. The right answer explains **which error you catch where**, and how you guarantee that resources are still cleaned up when you can't catch it.

## When to use exceptions

An exception reports that a method **couldn't keep its promise**: if `File.ReadAllText` couldn't read the file, there's no meaningful text for it to return. Exceptions aren't cheap. Throwing one collects a stack trace and unwinds the call chain, so they shouldn't be used to drive normal control flow in a hot loop.

| Situation | Appropriate approach |
| --- | --- |
| A programming error (null argument, invalid index) | Throw an exception; it's a bug that needs fixing |
| An expected, frequent outcome (the user typed an invalid number) | A method that returns a `bool`, like `TryParse` |
| An environment failure (network, disk, database) | An exception; catch it in the layer that can do something meaningful about it |

```csharp
// Bad: an exception for an expected case
try { var age = int.Parse(input); } catch (FormatException) { /* ... */ }

// Good: the Try pattern
if (!int.TryParse(input, out var age))
    return "Please enter a number.";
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
    return Settings.Default;                  // we know what to do in this case
}
catch (JsonException ex)
{
    throw new InvalidOperationException($"'{path}' is not a valid settings file.", ex);
}
finally
{
    Console.WriteLine("Read attempted.");     // runs whether or not there was an error
}
```

- `catch` blocks are tried **from top to bottom**, and the first one that matches runs. That's why specific types come first and general ones last. If you write them the other way round, the compiler reports an error (CS0160).
- Only catch an exception you can **do something meaningful about**: recover, add context and rethrow, or log it at a boundary. Swallowing it with `catch (Exception) { }` is the fastest way to lose an error.
- `finally` runs even if you `return` from inside `try`, and even if an exception is thrown. The edge cases where it doesn't run: when the process is terminated with `Environment.FailFast`, or when a `StackOverflowException` happens. Neither of those can be caught.

## throw versus throw ex

There are two ways to rethrow an exception you've caught, and the difference comes up often in interviews:

```csharp
catch (Exception ex)
{
    logger.LogError(ex, "The order could not be saved");
    throw;        // correct: the original stack trace is kept
    // throw ex;  // wrong: the stack trace starts at THIS line, and where the error really happened is lost
}
```

If you want to add context, throw a new exception and pass the original as the **inner exception**: `throw new OrderException("...", ex);`. That way you keep both a meaningful message and the real cause.

## Exception filters: when

`when`, introduced in C# 6, adds a condition to a `catch` block:

```csharp
catch (HttpRequestException ex) when (ex.StatusCode == HttpStatusCode.NotFound)
{
    return null;
}
```

A filter has an important difference from writing an `if` inside `catch` and calling `throw;`: the filter condition is evaluated **before the stack is unwound**. If the condition is false, the exception carries on as if it had never been caught, and a memory dump still shows the state at the moment the error occurred.

## Argument validation

Rejecting invalid input at the start of a method (a guard clause) means the error is caught as close to its source as possible, with a clear message. Modern .NET provides ready-made helpers for this:

```csharp
public void Transfer(Account from, Account to, decimal amount)
{
    ArgumentNullException.ThrowIfNull(from);                 // .NET 6
    ArgumentNullException.ThrowIfNull(to);
    ArgumentOutOfRangeException.ThrowIfNegativeOrZero(amount);  // .NET 8
    // ...
}
```

These helpers work out the parameter name themselves through `CallerArgumentExpression`; you don't need to write `nameof(amount)`. `ArgumentException.ThrowIfNullOrEmpty` and `ThrowIfNullOrWhiteSpace` cover strings.

## Custom exceptions

Look at the built-in .NET types first: `ArgumentException`, `InvalidOperationException`, `NotSupportedException`, `TimeoutException`. A custom exception only makes sense if the caller will **catch it separately and do something different**.

```csharp
public sealed class InsufficientStockException(string sku, int requested, int available)
    : Exception($"{requested} of '{sku}' were requested, but only {available} are in stock.")
{
    public string Sku { get; } = sku;
    public int Requested { get; } = requested;
    public int Available { get; } = available;
}
```

- Its name ends in `Exception`.
- It carries the data needed to handle the error as **properties**; the caller shouldn't have to parse the message.
- The `[Serializable]` attribute and the constructor taking `SerializationInfo`, which you see in older guidelines, are no longer needed. That constructor became obsolete in .NET 8 (SYSLIB0051), because the `BinaryFormatter` it relied on was removed for security reasons.

## Releasing resources: IDisposable and using

The garbage collector only manages **memory**. Releasing unmanaged resources on time, such as file handles, network connections and database connections, is your responsibility. Types that hold these resources implement `IDisposable`, and `using` guarantees that `Dispose` is called even if there's an error:

```csharp
using (var connection = new SqlConnection(connectionString))
{
    connection.Open();
    // ...
}   // connection.Dispose() is called here

// C# 8: a using declaration; the variable is disposed at the end of its scope (the method)
using var reader = new StreamReader(path);
var firstLine = reader.ReadLine();
```

`using` is a `try/finally` that the compiler writes for you:

```csharp
var reader = new StreamReader(path);
try { /* ... */ }
finally { reader?.Dispose(); }
```

Types that need asynchronous cleanup (`DbContext`, most `Stream`s) also implement `IAsyncDisposable`. Use them with `await using`.

If your own type holds an `IDisposable` field, it should implement `IDisposable` too, and release that object in its `Dispose`. For a class that only holds managed objects, a simple `Dispose` is enough. Classes that need a finalizer (`~Finalizer`) because they hold an unmanaged handle directly are rare today; `SafeHandle` is used instead.

## Overflow checking: checked

In C#, integer arithmetic is **unchecked** by default: `int.MaxValue + 1` silently becomes `int.MinValue`. Use `checked` wherever overflow should count as an error:

```csharp
int max = int.MaxValue;
int wrapped = unchecked(max + 1);    // -2147483648
int safe = checked(max + 1);         // OverflowException
```

In calculations such as money, silent overflow is a serious bug. Turning checking on for the whole project with `<CheckForOverflowUnderflow>true</CheckForOverflowUnderflow>` is also an option.

## Exceptions in async code

- `await` rethrows the task's exception **as is**; `try/catch` works just like in synchronous code.
- `Task.WhenAll` waits for several tasks. If more than one fails, `await` throws only **the first** one; you can reach all of them through the `InnerExceptions` list of the task's `Exception` property (an `AggregateException`).
- `.Result` and `.Wait()` wrap the exception in an `AggregateException`, and can also cause deadlocks. Use `await`.
- An exception thrown in an `async void` method doesn't reach the caller and can crash the process. `async void` is only for event handlers.

## Asked in interviews

- **"Does `finally` always run?"** In normal flow, on `return`, and when an exception is thrown, yes. With `Environment.FailFast`, a `StackOverflowException`, or the process being killed from outside, no.
- **"Is it right to return errors as a result object (Result) instead of exceptions?"** For expected business-rule failures (insufficient stock, a validation error), a `Result<T>`-style type makes the flow explicit and cheap. Unexpected failures should remain exceptions. What matters is not mixing the two, and agreeing on a rule within the team.
- **"Where should exceptions be caught in a web API?"** Not in every endpoint, but centrally: in ASP.NET Core, with `IExceptionHandler` (.NET 8) and `ProblemDetails`. The details are in the "Request Pipeline, Middleware and Dependency Injection" lesson.

## Summary

- An exception reports that a method couldn't keep its promise. Use the Try pattern for expected, frequent cases.
- Only catch an exception you can do something meaningful about; don't swallow errors.
- Write `throw;` when rethrowing. `throw ex;` wipes the stack trace; use an inner exception to add context.
- A `when` filter decides without unwinding the stack.
- `using` and `await using` guarantee that resources are released even if there's an error.
- Integer overflow is silent by default; use `checked` where it matters.
