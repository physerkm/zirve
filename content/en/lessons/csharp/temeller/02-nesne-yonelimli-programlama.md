---
title: Classes, Inheritance and Interfaces
summary: The side of object-oriented programming in C# that interviews ask about. Encapsulation, virtual/override versus new, choosing between an abstract class and an interface, constructor order, and composition over inheritance.
---

"What's the difference between an abstract class and an interface?" and "When do `override` and `new` behave differently?" are staple C# interview questions. Memorizing the definitions isn't enough. The interviewer wants to see whether you understand the difference between a reference's **compile-time type** and the object's **runtime type**.

## Encapsulation: protect the state

A class's job is to protect its own rules. You expose members that enforce those rules, not the fields themselves.

```csharp
public class BankAccount
{
    private readonly List<decimal> _movements = [];

    public decimal Balance { get; private set; }   // readable, but can't be set from outside

    public void Withdraw(decimal amount)
    {
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(amount);
        if (amount > Balance)
            throw new InvalidOperationException("Insufficient balance.");

        Balance -= amount;
        _movements.Add(-amount);
    }
}
```

If the balance were `public decimal Balance;`, anyone could make it negative. With a property, reading is open and writing stays inside the class.

| Access modifier | Who can access it |
| --- | --- |
| `public` | Everyone |
| `private` | Only the declaring type (the default for class members) |
| `protected` | The type itself and types derived from it |
| `internal` | Everything in the same assembly (the default for top-level types) |
| `protected internal` | The same assembly **or** derived types |
| `private protected` | The same assembly **and** derived types |
| `file` | Only the same source file (C# 11, types only) |

Start with the narrowest access; opening a member up later is easy, but closing one that's already public breaks its callers.

## Inheritance and polymorphism

In C#, a class can derive from **a single class** but implement as many interfaces as it likes. A derived class can change the base class's behavior only where the base class **allows** it:

- `virtual`: "A derived class may change this."
- `override`: "I'm replacing the virtual member from the base class."
- `abstract`: "There's no body; a derived class **must** provide one."
- `sealed`: "Nobody can change this from here on" (on a class, it means nothing can derive from it).

```csharp
public abstract class Shape
{
    public abstract double Area();                         // every shape computes its own area
    public virtual string Describe() => $"A shape with area {Area():0.##}";
}

public sealed class Circle(double radius) : Shape
{
    public override double Area() => Math.PI * radius * radius;
}

public class Square(double side) : Shape
{
    public override double Area() => side * side;
    public override string Describe() => $"A square with side {side}";
}

Shape[] shapes = [new Circle(1), new Square(2)];
foreach (var shape in shapes)
    Console.WriteLine(shape.Describe());   // each object runs its own version
```

That's polymorphism: the calling code only knows about `Shape`, and **the object's actual type** decides which `Area` runs. Adding a new shape doesn't require changing the loop.

## override versus new: the most common trap

When a derived class declares a member with the same name as one in its base class, there are two options. The difference shows up when you reach the object through a reference **of the base class type**.

```csharp
public class Animal
{
    public virtual string Sound() => "...";
    public string Name() => "Animal";
}

public class Dog : Animal
{
    public override string Sound() => "Woof";      // replaces
    public new string Name() => "Dog";             // hides
}

Animal pet = new Dog();
Console.WriteLine(pet.Sound());   // "Woof"   : the runtime type decides
Console.WriteLine(pet.Name());    // "Animal" : the compile-time type decides

Dog dog = new Dog();
Console.WriteLine(dog.Name());    // "Dog"
```

- `override` is a **virtual call**: which method runs is chosen at runtime, based on the object's actual type.
- `new` declares a new, unrelated member. **The variable's type** decides which one runs. It breaks polymorphism; don't use it unless that's a deliberate choice. If you leave out `new`, the compiler warns you (CS0108), but the behavior is still hiding.

## Constructors and initialization order

When an object is created, the **base class's** constructor runs first, then the derived class's. If the base class has a constructor with parameters, the derived class must call it with `base(...)`.

```csharp
public class Employee(string name)
{
    public string Name { get; } = name;
}

public class Manager(string name, int reports) : Employee(name)
{
    public int Reports { get; } = reports;
}
```

A classic trap is **calling a virtual method from the base class constructor**. At that point the derived class's constructor hasn't run yet, so the overridden method runs on an object whose fields haven't been assigned.

```csharp
public class Base
{
    public Base() => Print();             // dangerous
    protected virtual void Print() { }
}

public class Derived : Base
{
    private readonly string _text = "ready";
    public Derived() { }
    protected override void Print() => Console.WriteLine(_text.Length);
}
```

Here the example happens to work, because the field initializer (`= "ready"`) runs **before** the base constructor. But if `_text` were assigned in the derived class's **constructor**, it would still be `null` when `Print` runs, and you'd get a `NullReferenceException`. The rule is simple: don't call virtual members from a constructor.

## Abstract class or interface?

| | Abstract class | Interface |
| --- | --- | --- |
| How many can you derive from / implement? | One | Unlimited |
| Can it hold state (fields)? | Yes | No (static fields only) |
| Constructor | Yes | No |
| Members with a body | Yes | Through default interface methods (C# 8) |
| Access modifiers | All of them | Members are `public` by default |
| Meaning | "Is a kind of" (is-a); shares code | "Can do" (can-do); just a contract |

The practical rule:

- To give unrelated types a common **capability**, use an interface: `IComparable<T>`, `IDisposable`, `IEnumerable<T>`.
- When types in the same family will **share code and state**, use an abstract class: `Stream`, `DbContext`.
- If you're unsure, start with an interface. It's also the most flexible option for testing (writing fakes) and dependency injection.

**Default interface methods** (C# 8) exist so you can add a new member to a published interface without breaking everyone who implements it. They aren't a multiple-inheritance tool. One subtlety: a default method can only be called **through the interface type**.

```csharp
public interface IGreeter
{
    string Name { get; }
    string Greet() => $"Hello, {Name}";       // default body
}

public class Robot : IGreeter
{
    public string Name => "R2";
}

IGreeter greeter = new Robot();
Console.WriteLine(greeter.Greet());       // works
// new Robot().Greet();                   // doesn't compile: Robot has no member named Greet
```

**Static abstract interface members** (C# 11) are the foundation of generic math: interfaces like `INumber<T>` put type-level members such as `T.Zero` or the `+` operator into the contract.

## Explicit interface implementation

If two interfaces require a member with the same name, or you want a member to be visible only through the interface, you implement it **explicitly**:

```csharp
public interface IFileLogger { void Write(string message); }
public interface IConsoleLogger { void Write(string message); }

public class Logger : IFileLogger, IConsoleLogger
{
    void IFileLogger.Write(string message) => File.AppendAllText("log.txt", message);
    void IConsoleLogger.Write(string message) => Console.WriteLine(message);
}
```

You can't call an explicitly implemented member through a variable of the class type; you have to convert to the interface first.

## Type conversion: is, as and pattern matching

The safe way to test what type a base class reference really holds is pattern matching:

```csharp
if (shape is Circle circle)
    Console.WriteLine("Circle");

var label = shape switch
{
    Circle => "circle",
    Square square when square.Area() > 10 => "large square",
    Square => "square",
    _ => "unknown",
};
```

- `(Circle)shape` throws `InvalidCastException` if the conversion fails.
- `shape as Circle` returns `null` if it fails (reference and nullable types only).
- A type pattern with `is` usually replaces both, and reads better.

If your code keeps asking for types with `is`/`switch`, stop and think: should this behavior have been a `virtual` method on those types?

## Composition over inheritance

Inheritance is powerful, but it's a tight coupling. The derived class comes to depend on the base class's internals, and a change in the base class affects the whole family. Hence the common advice: **if there's no real "is-a" relationship, use composition.**

```csharp
// Inheritance: Stack inherits ALL of List's methods; Insert(0, x) breaks the stack's rule.
public class BadStack<T> : List<T> { }

// Composition: only the intended operations are exposed; the internals stay hidden.
public class SimpleStack<T>
{
    private readonly List<T> _items = [];
    public void Push(T item) => _items.Add(item);
    public T Pop()
    {
        var item = _items[^1];
        _items.RemoveAt(_items.Count - 1);
        return item;
    }
}
```

This is the practical form of the **Liskov substitution principle** (the L in SOLID): a derived type must be usable anywhere the base type is expected, without behaving unexpectedly. The classic violation is a `Square` that derives from `Rectangle` and changes its height whenever its width changes.

## Asked in interviews

- **"What is polymorphism?"** The same call behaving differently depending on the object's actual type. In C#, you get it through `virtual`/`override` and interfaces.
- **"Does C# have multiple inheritance?"** Not for classes; a class derives from a single class but can implement many interfaces.
- **"Why use `sealed`?"** To protect the design (a class that wasn't meant to be derived from) and for a small performance gain: the runtime can turn a virtual call into a direct call. Making classes `sealed` by default is an increasingly common habit.
- **"Static class versus singleton?"** A static class can't be instantiated, can't implement interfaces, and can't be swapped for a fake in tests. In modern .NET, a singleton is usually registered in the DI container with `AddSingleton`.

## Summary

- Encapsulation: hide the fields, expose members that enforce the rules; start with the narrowest access.
- `override` runs based on the actual type; `new` runs based on the variable's type and breaks polymorphism.
- The base class constructor runs first; don't call virtual members from a constructor.
- Abstract class: shared code and state, single inheritance. Interface: a contract, as many as you like.
- Default interface methods are for versioning; they can only be called through the interface type.
- If there's no real "is-a" relationship, prefer composition over inheritance.
