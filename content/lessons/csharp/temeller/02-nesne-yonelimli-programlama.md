---
title: Sınıflar, Kalıtım ve Arayüzler
summary: C#'ta nesne yönelimli programlamanın mülakatta sorulan yüzü. Kapsülleme, virtual/override ile new farkı, soyut sınıf ile arayüz seçimi, kurucu sırası ve kalıtım yerine bileşim.
level: beginner
---

"Soyut sınıf ile arayüz arasındaki fark nedir?" ve "`override` ile `new` ne zaman farklı davranır?" C# mülakatlarının değişmez sorularıdır. Tanımı ezberlemek yetmez. Görüşmeci, bir referansın **derleme zamanı tipi** ile nesnenin **çalışma zamanı tipi** arasındaki farkı anlayıp anlamadığınıza bakar.

## Kapsülleme: durumu koruyun

Bir sınıfın görevi, kendi kurallarını korumaktır. Dışarıya alanları değil, kuralları uygulayan üyeleri açarsınız.

```csharp
public class BankAccount
{
    private readonly List<decimal> _movements = [];

    public decimal Balance { get; private set; }   // okunur, dışarıdan atanamaz

    public void Withdraw(decimal amount)
    {
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(amount);
        if (amount > Balance)
            throw new InvalidOperationException("Yetersiz bakiye.");

        Balance -= amount;
        _movements.Add(-amount);
    }
}
```

Bakiye `public decimal Balance;` olsaydı herkes onu eksiye çekebilirdi. Özellik (property) ile okuma açık, yazma sınıfın içinde kalır.

| Erişim belirleyici | Kim erişebilir |
| --- | --- |
| `public` | Herkes |
| `private` | Yalnızca tanımlandığı tip (sınıf üyeleri için varsayılan) |
| `protected` | Tipin kendisi ve ondan türeyenler |
| `internal` | Aynı derleme (assembly) içindeki herkes (üst düzey tipler için varsayılan) |
| `protected internal` | Aynı derleme **ya da** türeyen tipler |
| `private protected` | Aynı derleme **ve** türeyen tipler |
| `file` | Yalnızca aynı kaynak dosya (C# 11, yalnızca tipler için) |

En dar erişimle başlayın; gerektiğinde açmak kolaydır, açılmış bir üyeyi geri kapatmak ise kullananları bozar.

## Kalıtım ve polimorfizm

C#'ta bir sınıf **tek bir sınıftan** türeyebilir, ama istediği kadar arayüz uygulayabilir. Türeyen sınıf, temel sınıfın davranışını yalnızca temel sınıf buna **izin verdiyse** değiştirebilir:

- `virtual`: "Türeyen sınıf bunu değiştirebilir."
- `override`: "Temel sınıftaki sanal üyenin yerini alıyorum."
- `abstract`: "Gövdesi yok; türeyen sınıf yazmak **zorunda**."
- `sealed`: "Buradan sonra kimse değiştiremez" (sınıfa yazılırsa sınıftan türetilemez).

```csharp
public abstract class Shape
{
    public abstract double Area();                         // her şekil kendi alanını hesaplar
    public virtual string Describe() => $"Alanı {Area():0.##} olan şekil";
}

public sealed class Circle(double radius) : Shape
{
    public override double Area() => Math.PI * radius * radius;
}

public class Square(double side) : Shape
{
    public override double Area() => side * side;
    public override string Describe() => $"Kenarı {side} olan kare";
}

Shape[] shapes = [new Circle(1), new Square(2)];
foreach (var shape in shapes)
    Console.WriteLine(shape.Describe());   // her nesne kendi sürümünü çalıştırır
```

Polimorfizm budur: çağrıyı yapan kod yalnızca `Shape` bilir; hangi `Area`'nın çalışacağına **nesnenin gerçek tipi** karar verir. Yeni bir şekil eklemek, döngüyü değiştirmeyi gerektirmez.

## override ile new: en sık sorulan tuzak

Türeyen sınıfta temel sınıftaki bir üyeyle aynı adlı bir üye yazdığınızda iki seçenek vardır. Fark, nesneye **temel sınıf tipinden** bir referansla eriştiğinizde ortaya çıkar.

```csharp
public class Animal
{
    public virtual string Sound() => "...";
    public string Name() => "Hayvan";
}

public class Dog : Animal
{
    public override string Sound() => "Hav";       // yerini alır
    public new string Name() => "Köpek";           // gizler (hiding)
}

Animal pet = new Dog();
Console.WriteLine(pet.Sound());   // "Hav"    : çalışma zamanı tipine bakılır
Console.WriteLine(pet.Name());    // "Hayvan" : derleme zamanı tipine bakılır

Dog dog = new Dog();
Console.WriteLine(dog.Name());    // "Köpek"
```

- `override` **sanal çağrıdır**: hangi metodun çalışacağı, nesnenin gerçek tipine göre çalışma zamanında seçilir.
- `new` yeni ve ilgisiz bir üye tanımlar. Hangisinin çalışacağını **değişkenin tipi** belirler. Polimorfizmi bozar; bilinçli bir tercih değilse kullanmayın. `new` yazmazsanız derleyici uyarı (CS0108) verir, ama davranış yine gizlemedir.

## Kurucular ve başlatma sırası

Bir nesne oluşturulurken önce **temel sınıfın** kurucusu, sonra türeyenin kurucusu çalışır. Temel sınıfın parametreli kurucusu varsa türeyen onu `base(...)` ile çağırmak zorundadır.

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

Klasik bir tuzak: temel sınıfın kurucusunda **sanal bir metot çağırmak**. O anda türeyen sınıfın kurucusu henüz çalışmamıştır; override edilmiş metot, alanları atanmamış bir nesnede çalışır.

```csharp
public class Base
{
    public Base() => Print();             // tehlikeli
    protected virtual void Print() { }
}

public class Derived : Base
{
    private readonly string _text = "hazır";
    public Derived() { }
    protected override void Print() => Console.WriteLine(_text.Length);
}
```

Burada alan ilk değer atayıcısı (`= "hazır"`) temel kurucudan **önce** çalıştığı için örnek sorunsuz görünür. Ama `_text` türeyenin **kurucusunda** atansaydı, `Print` çalışırken `null` olurdu ve `NullReferenceException` fırlardı. Kural basit: kurucuda sanal üye çağırmayın.

## Soyut sınıf mı, arayüz mü?

| | Soyut sınıf | Arayüz |
| --- | --- | --- |
| Kaç tanesinden türeyebilir/uygulayabilir? | Bir | Sınırsız |
| Durum (alan) tutabilir mi? | Evet | Hayır (yalnızca statik alan) |
| Kurucu | Var | Yok |
| Gövdeli üye | Var | Varsayılan arayüz metodu ile (C# 8) |
| Erişim belirleyici | Hepsi | Üyeler varsayılan olarak `public` |
| Anlamı | "Bir türüdür" (is-a), ortak kod paylaşır | "Şunu yapabilir" (can-do), yalnızca sözleşme |

Pratik kural:

- Birbiriyle ilgisiz tiplere ortak bir **yetenek** kazandıracaksanız arayüz: `IComparable<T>`, `IDisposable`, `IEnumerable<T>`.
- Aynı ailedeki tipler **kod ve durum paylaşacaksa** soyut sınıf: `Stream`, `DbContext`.
- Emin değilseniz arayüz ile başlayın. Test etmek (sahte nesne yazmak) ve bağımlılık enjeksiyonu için de en esnek seçenek odur.

**Varsayılan arayüz metotları** (C# 8), yayımlanmış bir arayüze, onu uygulayan herkesi bozmadan yeni üye eklemek için vardır. Çoklu kalıtım aracı değildir. Bir incelik: varsayılan metot yalnızca **arayüz tipinden** çağrılabilir.

```csharp
public interface IGreeter
{
    string Name { get; }
    string Greet() => $"Merhaba, {Name}";     // varsayılan gövde
}

public class Robot : IGreeter
{
    public string Name => "R2";
}

IGreeter greeter = new Robot();
Console.WriteLine(greeter.Greet());       // çalışır
// new Robot().Greet();                   // derlenmez: Robot'ta Greet adlı üye yok
```

**Statik soyut arayüz üyeleri** (C# 11) ise generic matematiğin temelidir: `INumber<T>` gibi arayüzler, `T.Zero` ya da `+` işleci gibi tipe ait üyeleri sözleşmeye koyar.

## Açık arayüz uygulaması

İki arayüz aynı adlı bir üye istiyorsa ya da bir üyeyi yalnızca arayüz üzerinden görünür yapmak istiyorsanız, üyeyi **açıkça** (explicit) uygularsınız:

```csharp
public interface IFileLogger { void Write(string message); }
public interface IConsoleLogger { void Write(string message); }

public class Logger : IFileLogger, IConsoleLogger
{
    void IFileLogger.Write(string message) => File.AppendAllText("log.txt", message);
    void IConsoleLogger.Write(string message) => Console.WriteLine(message);
}
```

Açık uygulanan üye, sınıf tipindeki bir değişkenden çağrılamaz; önce arayüze dönüştürmek gerekir.

## Tip dönüşümü: is, as ve desen eşleme

Bir temel sınıf referansının gerçekte hangi tipte olduğunu sınamanın güvenli yolu desen eşlemedir:

```csharp
if (shape is Circle circle)
    Console.WriteLine("Daire");

var label = shape switch
{
    Circle => "daire",
    Square square when square.Area() > 10 => "büyük kare",
    Square => "kare",
    _ => "bilinmeyen",
};
```

- `(Circle)shape` dönüşüm başarısızsa `InvalidCastException` fırlatır.
- `shape as Circle` başarısızsa `null` döner (yalnızca referans ve nullable tiplerde).
- `is` ile tip deseni ikisinin yerini çoğu zaman daha okunaklı biçimde alır.

Kodunuz sürekli `is`/`switch` ile tip soruyorsa durup düşünün: bu davranış o tiplerin içinde bir `virtual` metot olmalı mıydı?

## Kalıtım yerine bileşim

Kalıtım güçlü ama sıkı bir bağdır. Türeyen sınıf, temel sınıfın iç ayrıntılarına bağımlı hâle gelir ve temel sınıftaki bir değişiklik bütün aileyi etkiler. Bu yüzden yaygın tavsiye: **"is-a" ilişkisi gerçekten yoksa bileşim (composition) kullanın.**

```csharp
// Kalıtım: Stack, List'in BÜTÜN metotlarını devralır; Insert(0, x) ile yığının kuralı bozulur.
public class BadStack<T> : List<T> { }

// Bileşim: yalnızca istenen işlemler açılır; iç yapı gizli kalır.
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

Bu, **Liskov yerine geçme ilkesinin** (SOLID'deki L) pratik karşılığıdır: türeyen tip, temel tipin beklendiği her yerde, beklenmedik bir davranış göstermeden kullanılabilmelidir. Klasik ihlal, `Rectangle`'dan türeyen ve genişlik değişince yüksekliği de değiştiren `Square`'dir.

## Mülakatta sorulur

- **"Polimorfizm nedir?"** Aynı çağrının, nesnenin gerçek tipine göre farklı davranması. C#'ta `virtual`/`override` ve arayüzlerle sağlanır.
- **"C#'ta çoklu kalıtım var mı?"** Sınıflar için yok; bir sınıf tek bir sınıftan türer ama çok sayıda arayüz uygulayabilir.
- **"`sealed` neden kullanılır?"** Tasarımı korumak (türetilmesi düşünülmemiş sınıf) ve küçük bir performans kazancı: çalışma zamanı sanal çağrıyı doğrudan çağrıya çevirebilir. Varsayılan olarak `sealed` yazmak giderek yaygınlaşan bir alışkanlıktır.
- **"Statik sınıf ile tekil nesne (singleton) farkı?"** Statik sınıf örneklenemez, arayüz uygulayamaz ve test için yerine sahtesi konamaz. Modern .NET'te tekil nesne genellikle DI kapsayıcısına `AddSingleton` ile kaydedilir.

## Özet

- Kapsülleme: alanları gizleyin, kuralları uygulayan üyeleri açın; en dar erişimle başlayın.
- `override` gerçek tipe göre çalışır; `new` değişkenin tipine göre çalışır ve polimorfizmi bozar.
- Önce temel sınıfın kurucusu çalışır; kurucuda sanal üye çağırmayın.
- Soyut sınıf: ortak kod ve durum, tek kalıtım. Arayüz: sözleşme, sınırsız sayıda.
- Varsayılan arayüz metotları sürüm yönetimi içindir; yalnızca arayüz tipinden çağrılır.
- Gerçek bir "is-a" ilişkisi yoksa kalıtım yerine bileşim.
