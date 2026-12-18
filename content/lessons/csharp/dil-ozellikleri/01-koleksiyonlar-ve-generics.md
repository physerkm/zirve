---
title: Koleksiyonlar ve Generic'ler
summary: Hangi koleksiyon ne zaman seçilir, List ve Dictionary içeride nasıl çalışır, generic kısıtlar ne işe yarar, kovaryans ve kontravaryans ne demektir?
level: intermediate
---

"Bu veriyi hangi koleksiyonda tutarsınız?" sorusu basit görünür, ama yanıt adayın karmaşıklık, bellek ve doğruluk hakkında nasıl düşündüğünü gösterir. Bu derste .NET koleksiyonlarının içeride nasıl çalıştığını, generic'lerin neyi çözdüğünü ve mülakatlarda en sık karıştırılan konu olan varyansı görüyoruz.

## Generic'ler neyi çözer?

.NET'in ilk sürümündeki `ArrayList` her şeyi `object` olarak tutuyordu:

```csharp
var list = new ArrayList();
list.Add(42);          // int kutulanır (boxing): heap'te yeni bir nesne
list.Add("kırk iki");  // derleyici itiraz etmez
int x = (int)list[1];  // çalışma anında InvalidCastException
```

Generic'ler iki sorunu birden çözer:

- **Tip güvenliği:** `List<int>`'e dizgi eklemeye çalışmak derleme hatasıdır.
- **Performans:** `List<int>` değerleri doğrudan bir `int[]` içinde tutar; kutulama yoktur.

.NET'te generic'ler çalışma zamanında da gerçek tiplerdir. Java'daki gibi derlemede silinmezler. JIT, değer tipleri için her tipe (`List<int>`, `List<double>`) özel kod üretir; referans tipleri için tek bir kodu paylaşır. Bu yüzden `typeof(T)` çalışır ve `List<int>` ile `List<string>` farklı tiplerdir.

Bir sonucu da şudur: **generic bir tipteki statik alan her tip argümanı için ayrıdır.** `Cache<User>.Count` ile `Cache<Order>.Count` birbirinden bağımsız iki alandır.

## Generic metotlar ve kısıtlar

Tip argümanı çoğu zaman çağrıdan çıkarılır:

```csharp
static T Largest<T>(IEnumerable<T> items) where T : IComparable<T>
{
    using var e = items.GetEnumerator();
    if (!e.MoveNext()) throw new InvalidOperationException("Koleksiyon boş.");
    var max = e.Current;
    while (e.MoveNext())
        if (e.Current.CompareTo(max) > 0) max = e.Current;
    return max;
}

int[] scores = [3, 9, 4];
var top = Largest(scores);   // T = int, derleyici çıkarır
```

Kısıt (`where`) olmadan `T` hakkında yalnızca `object`'te olanı bilirsiniz. Kısıtlar, `T` ile ne yapabileceğinizi derleyiciye söyler:

| Kısıt | Anlamı |
| --- | --- |
| `where T : class` / `struct` | Referans tipi / null olamayan değer tipi |
| `where T : notnull` | Null olamayan herhangi bir tip |
| `where T : new()` | Parametresiz kurucusu var; `new T()` yazılabilir |
| `where T : Entity` | Bu sınıftan türemiş |
| `where T : IComparable<T>` | Bu arayüzü uyguluyor |
| `where T : unmanaged` | İçinde referans olmayan değer tipi (ham bellek işlemleri için) |
| `where T : INumber<T>` | Sayısal tip (.NET 7 generic math) |
| `where T : allows ref struct` | `Span<T>` gibi `ref struct`'lar da kabul edilir (C# 13) |

`default(T)`, referans tipleri için `null`, değer tipleri için sıfırlanmış değerdir.

### Generic math

.NET 7 ile arayüzlerde statik soyut üyeler geldi. Sayısal tipler artık `INumber<T>` gibi arayüzler uyguluyor. Bu sayede her sayı tipi için ayrı ayrı metot yazmak gerekmiyor:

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
Sum(prices);    // 4,0 (decimal)
```

## Kovaryans ve kontravaryans

Bir `Circle`, bir `Shape`'tir. Peki bir `List<Circle>`, bir `List<Shape>` midir? **Hayır.** Öyle olsaydı şu kod derlenirdi:

```csharp
List<Shape> shapes = new List<Circle>();   // derleme hatası, iyi ki
shapes.Add(new Square());                  // dairelerin listesine kare!
```

`List<T>` hem okur hem yazar, bu yüzden **değişmezdir** (invariant). Ama yalnızca okuyan ya da yalnızca yazan arayüzler güvenle esneyebilir:

| | Anahtar sözcük | Yön | Örnek |
| --- | --- | --- | --- |
| Kovaryans | `out T` | `T` yalnızca **çıkar** (döndürülür) | `IEnumerable<Circle>` → `IEnumerable<Shape>` |
| Kontravaryans | `in T` | `T` yalnızca **girer** (parametre olur) | `Action<Shape>` → `Action<Circle>` |

```csharp
IEnumerable<Shape> shapes = new List<Circle>();     // kovaryans: yalnızca okunur, güvenli
Action<Shape> draw = s => Console.WriteLine(s);
Action<Circle> drawCircle = draw;                   // kontravaryans: Shape alan, Circle'ı da alır
```

Pratik sonucu: metot parametresinde işinize yeten, en az şey isteyen arayüzü kullanın. `double TotalArea(List<Shape> shapes)` yazarsanız çağıran `List<Circle>`'ı kopyalamak zorunda kalır. `IEnumerable<Shape>` ya da `IReadOnlyList<Shape>` yazarsanız doğrudan verebilir.

Varyans yalnızca **arayüzlerde ve delegelerde**, yalnızca **referans tiplerinde** çalışır: `IEnumerable<int>`, `IEnumerable<object>`'e dönüşmez. Dizilerin eski bir istisnası vardır: `Shape[] shapes = new Circle[1];` derlenir, ama `shapes[0] = new Square();` çalışma anında `ArrayTypeMismatchException` fırlatır.

## Koleksiyon seçimi

| İhtiyaç | Koleksiyon | Temel işlemler |
| --- | --- | --- |
| Sıralı liste, indeksle erişim | `List<T>` | İndeks O(1), sona ekleme O(1)*, arama O(n), başa ekleme O(n) |
| Anahtarla arama | `Dictionary<TKey, TValue>` | Ekleme, arama, silme O(1)* |
| Tekillik, üyelik sorgusu | `HashSet<T>` | `Contains` O(1)*, küme işlemleri |
| İlk giren ilk çıkar | `Queue<T>` | O(1) |
| Son giren ilk çıkar | `Stack<T>` | O(1) |
| Önceliğe göre çıkar | `PriorityQueue<TElement, TPriority>` (.NET 6) | Ekleme ve çıkarma O(log n) |
| Sıralı anahtarlar | `SortedDictionary`, `SortedSet` | O(log n) |
| Bir kez kurulup çok okunan | `FrozenDictionary`, `FrozenSet` (.NET 8) | En hızlı okuma, değiştirilemez |
| Çok iş parçacığından yazma | `ConcurrentDictionary`, `Channel<T>` | "C#'ta Eşzamanlılık" dersinde |

\* Ortalama ya da amortize. Hash tabanlı koleksiyonlarda en kötü durum O(n)'dir.

`LinkedList<T>` teoride ortadan silmeyi O(1) yapar, ama düğümler bellekte dağınık durduğu için pratikte çoğu zaman `List<T>`'den yavaştır. Mülakatta bunu söylemek iyi bir işarettir.

## List içeride: büyüyen dizi

`List<T>` bir dizinin etrafındaki sarmalayıcıdır. Dizi dolunca **iki katı** büyüklükte yeni bir dizi ayrılır ve elemanlar kopyalanır. Tek tek bakıldığında bazı eklemeler pahalıdır, ama toplamda ekleme başına maliyet sabittir (amortize O(1)).

- Kaç eleman geleceğini biliyorsanız kapasiteyi baştan verin: `new List<Order>(count)`. Gereksiz büyütme ve kopyalamadan kurtulursunuz.
- `Insert(0, x)` ve `RemoveAt(0)` bütün elemanları kaydırır: O(n). Baştan sık çıkarma gerekiyorsa `Queue<T>`, iki uçta da ekleme ve çıkarma gerekiyorsa `LinkedList<T>` düşünün.
- `foreach` sırasında listeyi değiştirmek `InvalidOperationException` fırlatır. Koşula göre silmek için `RemoveAll(predicate)` kullanın; tek geçişte, O(n) çalışır.

## Dictionary ve HashSet nasıl çalışır?

`Dictionary` anahtarın `GetHashCode()` değeriyle bir **kova** (bucket) seçer. Aynı kovaya düşen anahtarları `Equals` ile ayırt eder. Bu yüzden anahtar olarak kullanılan bir tipin iki sözleşmeye uyması gerekir:

1. `Equals` ile eşit olan iki nesnenin `GetHashCode` değeri **aynı** olmalıdır.
2. Nesne sözlükteyken hash'ini etkileyen alanlar **değişmemelidir**.

Bir sınıf varsayılan olarak **referans eşitliği** kullanır: aynı değerlere sahip iki ayrı `Point` nesnesi, sözlük için iki farklı anahtardır. Değer eşitliği isteyen anahtarlar için en kolay yol `record` (tercihen `readonly record struct`) kullanmaktır; derleyici `Equals` ve `GetHashCode`'u alanlardan üretir.

```csharp
public readonly record struct Point(int X, int Y);

var cities = new Dictionary<Point, string> { [new Point(39, 32)] = "Ankara" };
var name = cities[new Point(39, 32)];   // "Ankara": aynı değerler, aynı anahtar
```

Diğer pratik noktalar:

- Var olup olmadığını denetleyip okumak için `ContainsKey` ve ardından indeksleyici yerine **`TryGetValue`** kullanın: arama bir kez yapılır.
- Dizgi anahtarlarda karşılaştırmayı açıkça seçin: `new Dictionary<string, User>(StringComparer.OrdinalIgnoreCase)`.
- Sözlüğün sırası **garanti değildir**. Sıra gerekiyorsa sıralı bir koleksiyon kullanın ya da okurken sıralayın.

## Ne döndürmeli, ne almalı?

- **Parametre olarak** yapacağınız işe yeten en genel arayüzü alın: yalnızca dolaşacaksanız `IEnumerable<T>`, sayı ve indeks gerekiyorsa `IReadOnlyList<T>`.
- **Dönüş değeri olarak** çağıranın değiştirmemesi gereken veriyi `IReadOnlyList<T>` ya da `IReadOnlyDictionary<TKey, TValue>` olarak verin. Sınıfın iç listesini `List<T>` olarak dışarı açmak, kapsüllemeyi bozar.
- `IEnumerable<T>` döndürüp onu birden çok kez dolaşmak, arkadaki sorgunun (ör. LINQ ya da veritabanı) her seferinde yeniden çalışmasına yol açabilir. Ayrıntısı "Delegeler, Lambda ve LINQ" dersinde.

C# 12'nin koleksiyon ifadeleri bütün bu tipler için aynı sözdizimini sunar: `List<int> a = [1, 2, 3];`, `int[] b = [..a, 4];`, `IReadOnlyList<int> c = [];`.

## Mülakatta sorulur

- **"`Dictionary`'de arama neden O(1)?"** Anahtarın hash'i doğrudan bir kovayı gösterir; kovada genellikle bir ya da birkaç eleman vardır. Hash'ler kötü dağılırsa O(n)'e düşer.
- **"Kendi sınıfımı sözlük anahtarı yaptım, aradığımı bulamıyorum. Neden?"** Sınıf referans eşitliği kullanıyor ya da `Equals` ezilmiş ama `GetHashCode` ezilmemiş. Ya da anahtar sözlükteyken değiştirildi. Çözüm: `record` ya da tutarlı bir `Equals`/`GetHashCode` çifti ve değişmez anahtarlar.
- **"`List<Circle>`'ı `List<Shape>` alan metoda neden veremiyorum?"** `List<T>` değişmezdir (invariant). Metot yalnızca okuyorsa parametreyi `IEnumerable<Shape>` ya da `IReadOnlyList<Shape>` yapın; bunlar kovaryanttır.
- **"`List<T>.Add` neden bazen yavaş?"** Kapasite dolduğunda dizi iki katına büyütülüp kopyalanır. Toplamda amortize O(1)'dir; eleman sayısı biliniyorsa kapasite baştan verilir.

## Özet

- Generic'ler tip güvenliği sağlar ve değer tiplerinde kutulamayı ortadan kaldırır. .NET'te çalışma zamanında da gerçek tiplerdir.
- Kısıtlar, `T` ile neler yapılabileceğini belirler. `INumber<T>` ile sayısal kod bir kez yazılır.
- `out T` kovaryanstır (yalnızca çıkış), `in T` kontravaryanstır (yalnızca giriş). `List<T>` değişmezdir; parametrede `IEnumerable<T>` ya da `IReadOnlyList<T>` isteyin.
- Koleksiyonu erişim biçimine göre seçin. Arama için `Dictionary`/`HashSet`, sıra için `Queue`/`Stack`, öncelik için `PriorityQueue`.
- Sözlük anahtarlarında `Equals` ile `GetHashCode` tutarlı olmalı ve anahtar değişmemelidir. `record` bunu kendiliğinden sağlar.
- `foreach` içinde listeyi değiştirmeyin; `RemoveAll` kullanın.
