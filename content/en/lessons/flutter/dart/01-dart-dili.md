---
title: The Dart Language
summary: A fast tour of Dart, Flutter's language, for people who know TypeScript and C#. The compilation model, null safety, classes and mixins, records and pattern matching, sealed classes, Futures, Streams, the event loop, and isolates.
---

Dart will feel familiar to anyone who knows C# and TypeScript: it is statically typed, class-based, and supports `async`/`await`. The differences that come up in interviews cluster in a few places: **null safety**, **const**, **mixins**, **sealed classes with pattern matching**, and **isolates** instead of threads.

## Where Dart fits: JIT and AOT

Dart is compiled in two ways, and Flutter uses both:

- **JIT** (just-in-time): during development, code runs on the Dart VM. Changed source can be **injected** into the running VM; Flutter's **hot reload** is built on this.
- **AOT** (ahead-of-time): in a release build, code is compiled straight to **machine code**. Startup is fast and performance is predictable; there is no compiler at runtime, and therefore no hot reload either.
- **Web:** Dart is compiled to JavaScript or to WebAssembly.

## Variables: var, final, const

```dart
var count = 0;              // type inference (int), can be reassigned
final now = DateTime.now(); // assigned once; the value is determined at runtime
const maxRetries = 3;       // compile-time constant

final list = [1, 2];
list.add(3);                // allowed: final only locks the variable

const frozen = [1, 2];
frozen.add(3);              // UnsupportedError at runtime: const is deeply immutable
```

- `final` is like C#'s `readonly` or JavaScript's `const`: the variable cannot be reassigned, but the object it points to can change.
- `const` must be known **at compile time** and is **deeply** immutable. `const` objects with the same value are shared as **a single instance**: `identical(const Point(1, 2), const Point(1, 2))` is true. Flutter's `const` widget optimization relies on this.

## Types and sound null safety

In Dart, types are **non-nullable** by default. You write a nullable type explicitly with `?`, and the compiler guarantees it ("sound": the type system preserves the null check at runtime too).

```dart
String name = 'Ada';
String? nickname;                         // can be null

int length = nickname?.length ?? 0;       // ?. safe access, ?? default value
print(nickname!.length);                  // !: "it's not null, trust me"; a runtime error if it is null
nickname ??= 'ada';                       // assign if null

late final String token;                  // assigned later; LateInitializationError if read before assignment
late final config = loadConfig();         // late + initializer: computed (lazily) on first access
```

**Type promotion:** after `if (nickname != null)`, a local variable is treated as `String`. This doesn't always work for class fields, because a getter could return a different value on each read. The fix: copy the value into a local variable. Keep `!` to a minimum; every `!` is a potential runtime error.

## Functions

```dart
// Required positional + named parameters
void connect(String host, {required int port, bool secure = true}) {}
connect('api.example.com', port: 443);

// Optional positional parameter
String greet(String name, [String greeting = 'Merhaba']) => '$greeting, $name';

// Arrow syntax is for a single expression; a closure captures the outer variable
int Function() makeCounter() {
  var count = 0;
  return () => ++count;
}
```

Functions are first-class values; **tear-offs** (referencing a function without calling it), as in `list.forEach(print)`, are common. Flutter widget constructors almost always use **named** parameters.

## Collections

```dart
final numbers = <int>[1, 2, 3];
final tags = <String>{'dart', 'flutter'};          // Set
final ages = <String, int>{'ada': 36};             // Map ({} on its own is a Map, not a Set)

final all = [0, ...numbers, ...?maybeMore];        // spread and null-aware spread
final menu = [
  'Ana sayfa',
  if (isAdmin) 'Yönetim',                          // collection if
  for (final tag in tags) '#$tag',                 // collection for
];
```

Collection if/for is used constantly in Flutter when building a `children` list: it's the counterpart of React's `{cond && <X/>}` and `.map()`.

## Classes

```dart
class Temperature {
  Temperature(this.celsius);                            // initializing formal
  Temperature.freezing() : this(0);                     // named + redirecting constructor
  Temperature.fromFahrenheit(double f)
      : assert(f >= -459.67),                           // initializer list: runs before the body
        celsius = (f - 32) * 5 / 9;

  final double celsius;
  double get fahrenheit => celsius * 9 / 5 + 32;        // getter
}

class Point {
  const Point(this.x, this.y);                          // const constructor: all fields are final
  final int x, y;
}

class Logger {
  factory Logger(String name) => _cache.putIfAbsent(name, () => Logger._(name));
  Logger._(this.name);                                  // private named constructor
  static final _cache = <String, Logger>{};
  final String name;
}
```

- Dart has no overloading; **named constructors** and named parameters are used instead.
- A **factory constructor** doesn't have to create a new object each time: it can return one from a cache, or return a subtype. `fromJson` constructors are usually factories.
- The `new` keyword is optional and is not written.
- **Privacy** comes from the `_` prefix and works at the **library** (file) level, **not the class** level: any code in the same file can access `_` members.

## Inheritance, mixins, and interfaces

```dart
abstract class Animal {
  String get name;
  void speak();                                // no body: abstract
}

mixin Swimmer {
  void swim() => print('Yüzüyor');
}

class Duck extends Animal with Swimmer {
  @override
  String get name => 'Ördek';
  @override
  void speak() => print('Vak');
}
```

- There is single inheritance (`extends`). To add behavior to several classes, use a **mixin** (`with`); a mixin can carry state and methods but has no constructor. Writing `mixin Swimmer on Animal` restricts it to specific types.
- **Every class defines an implicit interface.** Without writing a separate `IClock`, you can imitate any class with `implements`; this is very handy in tests:

```dart
class Clock { DateTime now() => DateTime.now(); }

class FakeClock implements Clock {
  @override
  DateTime now() => DateTime(2024, 1, 1);      // implements: every member is rewritten
}
```

Dart 3 class modifiers restrict this behavior: `interface class` (can only be implemented), `base class` (can only be extended), `final class` (neither, outside its library), `abstract interface class` (the counterpart of a pure C# `interface`), `sealed class` (below).

## Extension methods and generics

```dart
extension StringX on String {
  bool get isBlank => trim().isEmpty;
}
'  '.isBlank;   // true

T firstOr<T>(List<T> items, T fallback) => items.isEmpty ? fallback : items.first;
class Box<T extends num> { Box(this.value); final T value; }
```

Dart generics are **reified**, as in C#: the type argument exists at runtime too (`<int>[] is List<String>` is false). In TypeScript, by contrast, types are erased at compile time.

## Records, patterns, and sealed classes

A **record** is an anonymous, immutable tuple with value equality; it's the way to return several values from a function.

```dart
(String, int) user() => ('Ada', 36);
({double lat, double lng}) location() => (lat: 41.0, lng: 29.0);

final (name, age) = user();                  // destructuring
final (:lat, :lng) = location();
print(user() == ('Ada', 36));                // true: value equality
```

A **sealed class** requires all of its subtypes to be defined in the same library; that way the compiler knows every case and checks that a `switch` is **exhaustive**.

```dart
sealed class Result<T> {}
final class Ok<T> extends Result<T> { Ok(this.value); final T value; }
final class Err<T> extends Result<T> { Err(this.error); final Object error; }

String describe(Result<int> result) => switch (result) {
  Ok(value: > 100) => 'büyük',               // nested pattern
  Ok(:final value) => 'değer: $value',
  Err(:final error) => 'hata: $error',
};                                           // if a new subtype is added, this doesn't compile

// Validating JSON with a pattern
if (json case {'name': String name, 'age': int age} when age >= 18) {
  print('$name yetişkin');
}
```

This is the counterpart of TypeScript's discriminated unions and C#'s switch expressions. It's used heavily in state management (loading/error/data) and for API results.

## Asynchronous programming: Future

`Future<T>` is the counterpart of JavaScript's `Promise<T>` and C#'s `Task<T>`.

```dart
Future<User> loadUser(int id) async {
  try {
    final response = await api.get('/users/$id').timeout(const Duration(seconds: 5));
    return User.fromJson(response);
  } on TimeoutException {
    throw const UserLoadFailure('Zaman aşımı');
  } catch (error, stackTrace) {
    log('Yüklenemedi', error: error, stackTrace: stackTrace);
    rethrow;                                  // rethrow while preserving the stack trace
  }
}

final results = await Future.wait([loadUser(1), loadUser(2)]);   // Promise.all
final (user, orders) = await (loadUser(1), loadOrders(1)).wait;  // with a record, types are preserved
```

- `on Type` catches specific exceptions; `catch (e, s)` gives you the exception and the stack trace.
- **`Exception`** is for expected, recoverable conditions; **`Error`** (`StateError`, `TypeError`) is a programming bug and shouldn't be caught.
- The error of a Future that isn't `await`ed can be lost; the `unawaited_futures` lint rule catches this. If you deliberately don't wait, write `unawaited(...)`.

## Stream

A `Stream<T>` is **multiple** values arriving over time (a Future is a single value). It can be compared to C#'s `IAsyncEnumerable<T>` or an RxJS `Observable`.

```dart
Stream<int> countdown(int from) async* {     // async*: produces a Stream
  for (var i = from; i >= 0; i--) {
    await Future.delayed(const Duration(seconds: 1));
    yield i;                                 // yield return in C#
  }
}

await for (final n in countdown(3)) {        // await foreach in C#
  print(n);
}

final controller = StreamController<String>.broadcast();
final subscription = controller.stream.listen(print);
controller.add('merhaba');
await subscription.cancel();                 // if you don't cancel the subscription, memory leaks
await controller.close();
```

- **Single-subscription** (the default): only one listener; a second `listen` throws a `StateError`. It's for data whose order matters and that is consumed once, such as reading a file or an HTTP response body.
- **Broadcast:** there can be several listeners; events that arrive while nobody is listening are lost. It's for events such as clicks and notifications. You can convert with `stream.asBroadcastStream()`.

## The event loop and microtasks

Like JavaScript, Dart runs on a **single-threaded event loop**. There are two queues: the **microtask queue** and the **event queue** (I/O, timers, user events). The rule is the same as in JavaScript: **all** microtasks run before moving on to the next item in the event queue.

```dart
void main() {
  print('1');
  Future(() => print('2'));                  // event queue (like setTimeout 0)
  scheduleMicrotask(() => print('3'));       // microtask
  Future.microtask(() => print('4'));        // microtask
  print('5');
}
// Output: 1 5 3 4 2
```

An important difference: in JavaScript, the code inside `new Promise(executor)` runs **immediately**; in Dart, `Future(() => ...)` puts the computation on the event queue (use `Future.sync` to run it immediately). The body of an `async` function, however, runs synchronously up to the first `await` in both languages.

## Isolates

A long-running computation blocks the event loop; in Flutter that means **dropped frames** (jank). The solution is an **isolate**: an independent unit of execution with its own memory and its own event loop.

```dart
final products = await Isolate.run(() => parseProducts(hugeJson));
```

**Why not threads?** Isolates **don't share memory**; they only exchange messages. So no locks are needed, no data races occur, and each isolate's garbage collector doesn't pause the others. The cost: messages are generally copied, so sending large data to an isolate isn't cheap. `Isolate.run` is for one-off jobs; for a long-running worker, use `Isolate.spawn` with `SendPort`/`ReceivePort`. Flutter's `compute` function does the same job. There are no isolates on the web.

## Naming and tools

- `UpperCamelCase`: classes, enums, typedefs, extensions.
- `lowerCamelCase`: variables, functions, parameters, **and constants** (`const defaultTimeout`, not `DEFAULT_TIMEOUT`).
- `lowercase_with_underscores`: file, directory, and package names, and import prefixes (`import 'package:http/http.dart' as http;`).

```bash
dart format .        # the official formatter; ends style debates
dart analyze         # static analysis; rules come from analysis_options.yaml (lints / flutter_lints)
dart fix --apply     # automatic fixes suggested by the analyzer
dart test
```

## Asked in interviews

- **"What's the difference between `final` and `const`?"** `final` is assigned once at runtime; `const` is known at compile time, is deeply immutable, and instances with the same value are shared.
- **"How does hot reload work, and why isn't it in the release build?"** In development, new code is injected into the VM running with JIT; in release, AOT produces machine code and there is no compiler.
- **"What's the difference between `!` and `late`?"** Both tell the compiler "trust me". `!` checks for null at every use; `late` checks that the value was assigned on first read and enables lazy initialization.
- **"What's the difference between a mixin and inheritance?"** Inheritance is an "is a" relationship and there is only one; a mixin adds constructor-less pieces of behavior to several classes.
- **"If Dart is single-threaded, how do you do heavy work?"** I/O already doesn't block the event loop; you move CPU-heavy work to a separate isolate with `Isolate.run`/`compute`.
- **"What's the output of this code?"** First the synchronous lines, then all microtasks, and finally the event queue.

## Summary

- JIT in development (hot reload), AOT in release (fast startup); JavaScript or WebAssembly on the web.
- `final` is assigned once; `const` is known at compile time and is deeply immutable.
- Types are non-nullable by default; work with `?`, `?.`, and `??`, and use `!` and `late` sparingly.
- Every class is an interface; use mixins to share behavior, and sealed classes with an exhaustive `switch` for closed sets of states.
- A Future is one value, a Stream is a sequence of values; microtasks run before the event queue.
- Isolates don't share memory, they exchange messages; move heavy work off the main isolate with `Isolate.run`.
