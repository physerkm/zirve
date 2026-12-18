---
title: Collections and Generics
summary: Which collection do you choose when, how do List and Dictionary work inside, what are generic constraints for, and what do covariance and contravariance mean?
---

"Which collection would you keep this data in?" looks like a simple question, but the answer shows how a candidate thinks about complexity, memory and correctness. In this lesson we look at how .NET collections work inside, what generics solve, and variance, the topic most often mixed up in interviews.

## What do generics solve?

`ArrayList`, from the first version of .NET, kept everything as `object`:

```csharp
var list = new ArrayList();
list.Add(42);          // the int is boxed: a new object on the heap
list.Add("forty-two"); // the compiler doesn't object
int x = (int)list[1];  // InvalidCastException at runtime
```

Generics solve two problems at once:

- **Type safety:** Trying to add a string to a `List<int>` is a compile error.
- **Performance:** `List<int>` keeps its values directly in an `int[]`; there's no boxing.

In .NET, generics are real types at runtime too. They aren't erased at compile time as in Java. For value types, the JIT generates specialized code for each type (`List<int>`, `List<double>`); for reference types, it shares a single piece of code. That's why `typeof(T)` works, and why `List<int>` and `List<string>` are different types.

One consequence: **a static field in a generic type is separate for each type argument.** `Cache<User>.Count` and `Cache<Order>.Count` are two independent fields.

## Generic methods and constraints

The type argument is usually inferred from the call:

```csharp
static T Largest<T>(IEnumerable<T> items) where T : IComparable<T>
{
    using var e = items.GetEnumerator();
    if (!e.MoveNext()) throw new InvalidOperationException("The collection is empty.");
    var max = e.Current;
    while (e.MoveNext())
        if (e.Current.CompareTo(max) > 0) max = e.Current;
    return max;
}

int[] scores = [3, 9, 4];
var top = Largest(scores);   // T = int, inferred by the compiler
```

Without a constraint (`where`), all you know about `T` is what's on `object`. Constraints tell the compiler what you can do with `T`:

| Constraint | Meaning |
| --- | --- |
| `where T : class` / `struct` | A reference type / a non-nullable value type |
| `where T : notnull` | Any non-nullable type |
| `where T : new()` | Has a parameterless constructor; you can write `new T()` |
| `where T : Entity` | Derives from this class |
| `where T : IComparable<T>` | Implements this interface |
| `where T : unmanaged` | A value type with no references inside (for raw memory operations) |
| `where T : INumber<T>` | A numeric type (.NET 7 generic math) |
| `where T : allows ref struct` | `ref struct`s such as `Span<T>` are accepted too (C# 13) |

`default(T)` is `null` for reference types and the zeroed value for value types.

### Generic math

.NET 7 brought static abstract members in interfaces. Numeric types now implement interfaces such as `INumber<T>`, so you no longer need to write a separate method for each number type:

```csharp
static T Sum<T>(IEnumerable<T> values) where T : INumber<T>
{
    var total = T.Zero;
    foreach (var v in values) total += v;
    return total;
}

int[] counts = [1, 2, 3];
decimal[] prices = [1.5m, 2.5m];
Sum(counts);    // 6 (int)
Sum(prices);    // 4.0 (decimal)
```

## Covariance and contravariance

A `Circle` is a `Shape`. So is a `List<Circle>` a `List<Shape>`? **No.** If it were, this code would compile:

```csharp
List<Shape> shapes = new List<Circle>();   // compile error, thankfully
shapes.Add(new Square());                  // a square in a list of circles!
```

`List<T>` both reads and writes, so it's **invariant**. But interfaces that only read or only write can safely flex:

| | Keyword | Direction | Example |
| --- | --- | --- | --- |
| Covariance | `out T` | `T` only **comes out** (is returned) | `IEnumerable<Circle>` → `IEnumerable<Shape>` |
| Contravariance | `in T` | `T` only **goes in** (is a parameter) | `Action<Shape>` → `Action<Circle>` |

```csharp
IEnumerable<Shape> shapes = new List<Circle>();     // covariance: read-only, safe
Action<Shape> draw = s => Console.WriteLine(s);
Action<Circle> drawCircle = draw;                   // contravariance: something that takes a Shape takes a Circle too
```

The practical consequence: for a method parameter, use the interface that asks for the least while still being enough for the job. If you write `double TotalArea(List<Shape> shapes)`, the caller has to copy a `List<Circle>`. If you write `IEnumerable<Shape>` or `IReadOnlyList<Shape>`, they can pass it directly.

Variance only works for **interfaces and delegates**, and only for **reference types**: `IEnumerable<int>` doesn't convert to `IEnumerable<object>`. Arrays have an old exception: `Shape[] shapes = new Circle[1];` compiles, but `shapes[0] = new Square();` throws an `ArrayTypeMismatchException` at runtime.

## Choosing a collection

| Need | Collection | Key operations |
| --- | --- | --- |
| Ordered list, access by index | `List<T>` | Index O(1), add at the end O(1)*, search O(n), insert at the front O(n) |
| Lookup by key | `Dictionary<TKey, TValue>` | Add, lookup, remove O(1)* |
| Uniqueness, membership checks | `HashSet<T>` | `Contains` O(1)*, set operations |
| First in, first out | `Queue<T>` | O(1) |
| Last in, first out | `Stack<T>` | O(1) |
| Take out by priority | `PriorityQueue<TElement, TPriority>` (.NET 6) | Enqueue and dequeue O(log n) |
| Sorted keys | `SortedDictionary`, `SortedSet` | O(log n) |
| Built once, read many times | `FrozenDictionary`, `FrozenSet` (.NET 8) | The fastest reads, can't be changed |
| Writes from many threads | `ConcurrentDictionary`, `Channel<T>` | In the "Concurrency in C#" lesson |

\* Average or amortized. For hash-based collections, the worst case is O(n).

In theory `LinkedList<T>` makes removing from the middle O(1), but because its nodes are scattered in memory, in practice it's usually slower than `List<T>`. Saying this in an interview is a good sign.

## List inside: a growing array

`List<T>` is a wrapper around an array. When the array is full, a new array **twice** the size is allocated and the elements are copied. Looked at one by one, some additions are expensive, but overall the cost per addition is constant (amortized O(1)).

- If you know how many elements are coming, give the capacity up front: `new List<Order>(count)`. You avoid unnecessary growing and copying.
- `Insert(0, x)` and `RemoveAt(0)` shift every element: O(n). If you frequently take from the front, consider `Queue<T>`; if you add and remove at both ends, consider `LinkedList<T>`.
- Changing a list during `foreach` throws an `InvalidOperationException`. To remove by a condition, use `RemoveAll(predicate)`; it works in a single pass, O(n).

## How do Dictionary and HashSet work?

`Dictionary` picks a **bucket** using the key's `GetHashCode()` value. It tells apart keys that land in the same bucket using `Equals`. That's why a type used as a key has to follow two contracts:

1. Two objects that are equal under `Equals` must have the **same** `GetHashCode` value.
2. While the object is in the dictionary, the fields that affect its hash **must not change**.

A class uses **reference equality** by default: two separate `Point` objects with the same values are two different keys as far as the dictionary is concerned. For keys that need value equality, the easiest route is a `record` (preferably a `readonly record struct`); the compiler generates `Equals` and `GetHashCode` from the fields.

```csharp
public readonly record struct Point(int X, int Y);

var cities = new Dictionary<Point, string> { [new Point(39, 32)] = "Ankara" };
var name = cities[new Point(39, 32)];   // "Ankara": same values, same key
```

Other practical points:

- To check whether a key exists and read it, use **`TryGetValue`** rather than `ContainsKey` followed by the indexer: the lookup happens once.
- For string keys, choose the comparison explicitly: `new Dictionary<string, User>(StringComparer.OrdinalIgnoreCase)`.
- A dictionary's order is **not guaranteed**. If you need an order, use a sorted collection or sort when reading.

## What to return, what to accept?

- **As a parameter**, accept the most general interface that's enough for the job: `IEnumerable<T>` if you'll only iterate, `IReadOnlyList<T>` if you need the count and an index.
- **As a return value**, hand out data the caller shouldn't change as `IReadOnlyList<T>` or `IReadOnlyDictionary<TKey, TValue>`. Exposing a class's internal list as a `List<T>` breaks encapsulation.
- Returning an `IEnumerable<T>` and iterating it more than once can make the query behind it (for example LINQ or a database) run again each time. The details are in the "Delegates, Lambdas, and LINQ" lesson.

C# 12 collection expressions give the same syntax for all of these types: `List<int> a = [1, 2, 3];`, `int[] b = [..a, 4];`, `IReadOnlyList<int> c = [];`.

## Asked in interviews

- **"Why is lookup in a `Dictionary` O(1)?"** The key's hash points directly to a bucket; a bucket usually holds one or a few elements. If the hashes are badly distributed, it degrades to O(n).
- **"I made my own class a dictionary key, and I can't find what I'm looking for. Why?"** The class uses reference equality, or `Equals` has been overridden but `GetHashCode` hasn't. Or the key was changed while it was in the dictionary. The fix: a `record`, or a consistent `Equals`/`GetHashCode` pair, and immutable keys.
- **"Why can't I pass a `List<Circle>` to a method that takes a `List<Shape>`?"** `List<T>` is invariant. If the method only reads, make the parameter `IEnumerable<Shape>` or `IReadOnlyList<Shape>`; those are covariant.
- **"Why is `List<T>.Add` sometimes slow?"** When the capacity is full, the array is doubled and copied. Overall it's amortized O(1); if the number of elements is known, the capacity is given up front.

## Summary

- Generics provide type safety and remove boxing for value types. In .NET they're real types at runtime too.
- Constraints determine what can be done with `T`. With `INumber<T>`, numeric code is written once.
- `out T` is covariance (output only), `in T` is contravariance (input only). `List<T>` is invariant; ask for `IEnumerable<T>` or `IReadOnlyList<T>` in parameters.
- Choose a collection by how you access it. `Dictionary`/`HashSet` for lookups, `Queue`/`Stack` for order, `PriorityQueue` for priority.
- For dictionary keys, `Equals` and `GetHashCode` must be consistent and the key must not change. A `record` takes care of this for you.
- Don't change a list inside `foreach`; use `RemoveAll`.
