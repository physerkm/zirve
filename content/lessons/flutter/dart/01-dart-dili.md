---
title: Dart Dili
summary: Flutter'ın dili Dart'ı TypeScript ve C# bilenler için hızlıca kuruyoruz. Derleme modeli, null safety, sınıflar ve mixin'ler, records ve pattern matching, sealed sınıflar, Future, Stream, event loop ve isolate'lar.
minutes: 25
level: intermediate
---

Dart, C# ve TypeScript bilen birine tanıdık gelir: statik tipli, sınıf tabanlı, `async`/`await` destekli. Mülakatta sorulan farklar ise birkaç yerde toplanır: **null safety**, **const**, **mixin'ler**, **sealed sınıflar ile pattern matching** ve thread yerine **isolate**.

## Dart'ın konumu: JIT ve AOT

Dart iki şekilde derlenir ve Flutter ikisini de kullanır:

- **JIT** (just-in-time): geliştirme sırasında kod Dart VM'de çalışır. Değişen kaynak, çalışan VM'e **enjekte edilebilir**; Flutter'ın **hot reload** özelliği buna dayanır.
- **AOT** (ahead-of-time): yayın derlemesinde kod doğrudan **makine koduna** çevrilir. Başlangıç hızlıdır, performans öngörülebilirdir; çalışma zamanında derleyici yoktur, dolayısıyla hot reload da yoktur.
- **Web:** Dart, JavaScript'e ya da WebAssembly'ye derlenir.

## Değişkenler: var, final, const

```dart
var count = 0;              // tip çıkarımı (int), yeniden atanabilir
final now = DateTime.now(); // bir kez atanır; değer çalışma zamanında belirlenir
const maxRetries = 3;       // derleme zamanı sabiti

final list = [1, 2];
list.add(3);                // serbest: final yalnızca değişkeni kilitler

const frozen = [1, 2];
frozen.add(3);              // çalışma zamanında UnsupportedError: const derinlemesine değişmezdir
```

- `final`, C#'taki `readonly` ya da JavaScript'teki `const` gibidir: değişken yeniden atanamaz, ama gösterdiği nesne değişebilir.
- `const` **derleme zamanında** bilinmelidir ve **derinlemesine** değişmezdir. Aynı değerli `const` nesneler **tek bir örnek** olarak paylaşılır: `identical(const Point(1, 2), const Point(1, 2))` doğrudur. Flutter'daki `const` widget optimizasyonu buna dayanır.

## Tipler ve sound null safety

Dart'ta tipler varsayılan olarak **null olamaz**. Null olabilecek tipi `?` ile açıkça yazarsınız ve derleyici bunu garanti eder ("sound": tip sistemi null denetimini çalışma zamanında da korur).

```dart
String name = 'Ada';
String? nickname;                         // null olabilir

int length = nickname?.length ?? 0;       // ?. güvenli erişim, ?? varsayılan değer
print(nickname!.length);                  // !: "null değil, eminim"; null ise çalışma zamanında hata
nickname ??= 'ada';                       // null ise ata

late final String token;                  // sonra atanacak; atanmadan okunursa LateInitializationError
late final config = loadConfig();         // late + başlangıç değeri: ilk erişimde (tembel) hesaplanır
```

**Tip daraltma** (promotion): `if (nickname != null)` sonrasında yerel değişken `String` sayılır. Sınıf alanlarında bu her zaman çalışmaz, çünkü bir getter iki okumada farklı değer döndürebilir. Çözüm: değeri yerel bir değişkene kopyalayın. `!` kullanımını en aza indirin; her `!` olası bir çalışma zamanı hatasıdır.

## Fonksiyonlar

```dart
// Konumsal zorunlu + isimli parametreler
void connect(String host, {required int port, bool secure = true}) {}
connect('api.example.com', port: 443);

// Opsiyonel konumsal parametre
String greet(String name, [String greeting = 'Merhaba']) => '$greeting, $name';

// Ok sözdizimi tek ifade içindir; closure dış değişkeni yakalar
int Function() makeCounter() {
  var count = 0;
  return () => ++count;
}
```

Fonksiyonlar birinci sınıf değerdir; `list.forEach(print)` gibi **tear-off** (fonksiyonu çağırmadan referans vermek) yaygındır. Flutter widget yapıcıları neredeyse her zaman **isimli** parametre kullanır.

## Koleksiyonlar

```dart
final numbers = <int>[1, 2, 3];
final tags = <String>{'dart', 'flutter'};          // Set
final ages = <String, int>{'ada': 36};             // Map ({} tek başına Map'tir, Set değil)

final all = [0, ...numbers, ...?maybeMore];        // spread ve null-aware spread
final menu = [
  'Ana sayfa',
  if (isAdmin) 'Yönetim',                          // collection if
  for (final tag in tags) '#$tag',                 // collection for
];
```

Collection if/for, Flutter'da `children` listesi kurarken sürekli kullanılır: React'teki `{cond && <X/>}` ve `.map()` karşılığıdır.

## Sınıflar

```dart
class Temperature {
  Temperature(this.celsius);                            // initializing formal
  Temperature.freezing() : this(0);                     // isimli + yönlendiren yapıcı
  Temperature.fromFahrenheit(double f)
      : assert(f >= -459.67),                           // initializer list: gövdeden önce çalışır
        celsius = (f - 32) * 5 / 9;

  final double celsius;
  double get fahrenheit => celsius * 9 / 5 + 32;        // getter
}

class Point {
  const Point(this.x, this.y);                          // const yapıcı: bütün alanlar final
  final int x, y;
}

class Logger {
  factory Logger(String name) => _cache.putIfAbsent(name, () => Logger._(name));
  Logger._(this.name);                                  // özel isimli yapıcı
  static final _cache = <String, Logger>{};
  final String name;
}
```

- Dart'ta aşırı yükleme (overloading) yoktur; bunun yerine **isimli yapıcılar** ve isimli parametreler kullanılır.
- **Factory yapıcı** her seferinde yeni nesne üretmek zorunda değildir: önbellekten döndürebilir ya da bir alt tip döndürebilir. `fromJson` yapıcıları çoğunlukla factory'dir.
- `new` anahtar sözcüğü isteğe bağlıdır ve yazılmaz.
- **Gizlilik** `_` önekiyle sağlanır ve **sınıf değil kütüphane** (dosya) düzeyindedir: aynı dosyadaki her kod `_` üyelere erişebilir.

## Kalıtım, mixin'ler ve arayüzler

```dart
abstract class Animal {
  String get name;
  void speak();                                // gövdesiz: soyut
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

- Tekli kalıtım vardır (`extends`). Davranışı birden çok sınıfa eklemek için **mixin** (`with`) kullanılır; mixin durum ve metot taşıyabilir, ama yapıcısı yoktur. `mixin Swimmer on Animal` yazarak yalnızca belirli tiplere uygulanmasını sağlayabilirsiniz.
- **Her sınıf örtük bir arayüz tanımlar.** Ayrı bir `IClock` yazmadan, herhangi bir sınıfı `implements` ile taklit edebilirsiniz; testlerde çok işe yarar:

```dart
class Clock { DateTime now() => DateTime.now(); }

class FakeClock implements Clock {
  @override
  DateTime now() => DateTime(2024, 1, 1);      // implements: bütün üyeler yeniden yazılır
}
```

Dart 3 sınıf niteleyicileri bu davranışı kısıtlar: `interface class` (yalnızca uygulanabilir), `base class` (yalnızca kalıtılabilir), `final class` (kütüphane dışında ikisi de yasak), `abstract interface class` (C#'taki saf `interface` karşılığı), `sealed class` (aşağıda).

## Extension metotlar ve generics

```dart
extension StringX on String {
  bool get isBlank => trim().isEmpty;
}
'  '.isBlank;   // true

T firstOr<T>(List<T> items, T fallback) => items.isEmpty ? fallback : items.first;
class Box<T extends num> { Box(this.value); final T value; }
```

Dart generics'i C#'taki gibi **reified**'dır: tip argümanı çalışma zamanında da vardır (`<int>[] is List<String>` yanlıştır). TypeScript'te ise tipler derlemede silinir.

## Records, patterns ve sealed sınıflar

**Record**, isimsiz, değişmez ve değer eşitlikli bir demettir; bir fonksiyondan birden çok değer döndürmenin yoludur.

```dart
(String, int) user() => ('Ada', 36);
({double lat, double lng}) location() => (lat: 41.0, lng: 29.0);

final (name, age) = user();                  // yapı bozma (destructuring)
final (:lat, :lng) = location();
print(user() == ('Ada', 36));                // true: değer eşitliği
```

**Sealed sınıf**, alt tiplerinin hepsinin aynı kütüphanede tanımlanmasını şart koşar; böylece derleyici bütün durumları bilir ve `switch`'in **eksiksiz** (exhaustive) olduğunu denetler.

```dart
sealed class Result<T> {}
final class Ok<T> extends Result<T> { Ok(this.value); final T value; }
final class Err<T> extends Result<T> { Err(this.error); final Object error; }

String describe(Result<int> result) => switch (result) {
  Ok(value: > 100) => 'büyük',               // iç içe desen
  Ok(:final value) => 'değer: $value',
  Err(:final error) => 'hata: $error',
};                                           // yeni bir alt tip eklenirse burası derlenmez

// Desenle JSON doğrulama
if (json case {'name': String name, 'age': int age} when age >= 18) {
  print('$name yetişkin');
}
```

Bu, TypeScript'teki ayrımlı birleşimlerin (discriminated union) ve C#'taki switch ifadelerinin karşılığıdır. Durum yönetiminde (yükleniyor/hata/veri) ve API sonuçlarında çok kullanılır.

## Asenkron programlama: Future

`Future<T>`, JavaScript'teki `Promise<T>` ve C#'taki `Task<T>` karşılığıdır.

```dart
Future<User> loadUser(int id) async {
  try {
    final response = await api.get('/users/$id').timeout(const Duration(seconds: 5));
    return User.fromJson(response);
  } on TimeoutException {
    throw const UserLoadFailure('Zaman aşımı');
  } catch (error, stackTrace) {
    log('Yüklenemedi', error: error, stackTrace: stackTrace);
    rethrow;                                  // yığın izini koruyarak yeniden fırlat
  }
}

final results = await Future.wait([loadUser(1), loadUser(2)]);   // Promise.all
final (user, orders) = await (loadUser(1), loadOrders(1)).wait;  // record ile, tipler korunur
```

- `on Tip` belirli istisnaları yakalar, `catch (e, s)` istisna ve yığın izini verir.
- **`Exception`** beklenen, ele alınabilir durumlar içindir; **`Error`** (`StateError`, `TypeError`) programlama hatasıdır ve yakalanmamalıdır.
- `await` edilmeyen Future'ın hatası kaybolabilir; `unawaited_futures` lint kuralı bunu yakalar. Bilerek beklemiyorsanız `unawaited(...)` yazın.

## Stream

`Stream<T>`, zaman içinde gelen **birden çok** değerdir (Future tek değerdir). C#'taki `IAsyncEnumerable<T>` ya da RxJS `Observable` ile karşılaştırılabilir.

```dart
Stream<int> countdown(int from) async* {     // async*: Stream üretir
  for (var i = from; i >= 0; i--) {
    await Future.delayed(const Duration(seconds: 1));
    yield i;                                 // C#'taki yield return
  }
}

await for (final n in countdown(3)) {        // C#'taki await foreach
  print(n);
}

final controller = StreamController<String>.broadcast();
final subscription = controller.stream.listen(print);
controller.add('merhaba');
await subscription.cancel();                 // aboneliği iptal etmezseniz bellek sızar
await controller.close();
```

- **Tek abonelikli** (single-subscription, varsayılan): yalnızca bir dinleyici; ikinci `listen` `StateError` fırlatır. Dosya okuma, HTTP yanıt gövdesi gibi sırası önemli ve bir kez tüketilen veriler içindir.
- **Broadcast:** birden çok dinleyici olabilir; dinleyici yokken gelen olaylar kaybolur. Tıklama, bildirim gibi olaylar içindir. `stream.asBroadcastStream()` ile dönüştürülebilir.

## Event loop ve mikro görevler

Dart da JavaScript gibi **tek thread'li bir event loop** ile çalışır. İki kuyruk vardır: **mikro görev kuyruğu** ve **olay kuyruğu** (G/Ç, zamanlayıcılar, kullanıcı olayları). Kural JavaScript'tekiyle aynıdır: olay kuyruğundan bir sonraki işe geçmeden önce **bütün** mikro görevler çalışır.

```dart
void main() {
  print('1');
  Future(() => print('2'));                  // olay kuyruğu (setTimeout 0 gibi)
  scheduleMicrotask(() => print('3'));       // mikro görev
  Future.microtask(() => print('4'));        // mikro görev
  print('5');
}
// Çıktı: 1 5 3 4 2
```

Önemli bir fark: JavaScript'te `new Promise(executor)` içindeki kod **hemen** çalışır; Dart'ta `Future(() => ...)` hesaplamayı olay kuyruğuna koyar (hemen çalıştırmak için `Future.sync`). `async` fonksiyonun gövdesi ise her iki dilde de ilk `await`'e kadar eşzamanlı çalışır.

## Isolate'lar

Uzun süren bir hesaplama event loop'u bloklar; Flutter'da bu **takılan kareler** (jank) demektir. Çözüm **isolate**'tır: kendi belleği ve kendi event loop'u olan bağımsız bir çalışma birimi.

```dart
final products = await Isolate.run(() => parseProducts(hugeJson));
```

**Neden thread değil?** Isolate'lar **bellek paylaşmaz**; yalnızca mesajlaşır. Bu yüzden kilit (lock) gerekmez, veri yarışı (data race) oluşmaz ve her isolate'ın çöp toplayıcısı diğerlerini durdurmaz. Bedeli: mesajlar genellikle kopyalanır, yani isolate'a büyük veri göndermek ucuz değildir. `Isolate.run` tek seferlik işler içindir; sürekli çalışan bir işçi için `Isolate.spawn` ve `SendPort`/`ReceivePort` kullanılır. Flutter'daki `compute` fonksiyonu aynı işi yapar. Web'de isolate yoktur.

## İsimlendirme ve araçlar

- `UpperCamelCase`: sınıflar, enum'lar, typedef'ler, extension'lar.
- `lowerCamelCase`: değişkenler, fonksiyonlar, parametreler **ve sabitler** (`const defaultTimeout`, `DEFAULT_TIMEOUT` değil).
- `lowercase_with_underscores`: dosya, klasör ve paket adları, import önekleri (`import 'package:http/http.dart' as http;`).

```bash
dart format .        # resmi biçimlendirici; stil tartışmasını bitirir
dart analyze         # statik analiz; kurallar analysis_options.yaml'dan (lints / flutter_lints)
dart fix --apply     # analizcinin önerdiği otomatik düzeltmeler
dart test
```

## Mülakatta sorulur

- **"`final` ile `const` farkı nedir?"** `final` çalışma zamanında bir kez atanır; `const` derleme zamanında bilinir, derinlemesine değişmezdir ve aynı değerli örnekler paylaşılır.
- **"Hot reload nasıl çalışır, neden yayın sürümünde yok?"** Geliştirmede JIT ile çalışan VM'e yeni kod enjekte edilir; yayında AOT ile makine kodu üretilir ve derleyici yoktur.
- **"`!` ile `late` arasındaki fark?"** İkisi de derleyiciye "bana güven" der. `!` her kullanımda null denetler; `late` ilk okumada atanmış olmayı denetler ve tembel başlatma sağlar.
- **"Mixin ile kalıtım arasındaki fark?"** Kalıtım "bir türüdür" ilişkisidir ve tektir; mixin, yapıcısız davranış parçalarını birden çok sınıfa ekler.
- **"Dart tek thread'liyse ağır işi nasıl yaparsınız?"** G/Ç zaten event loop'u bloklamaz; işlemci yoğun işi `Isolate.run`/`compute` ile ayrı isolate'a taşırsınız.
- **"Bu kodun çıktısı nedir?"** Önce eşzamanlı satırlar, sonra bütün mikro görevler, en son olay kuyruğu.

## Özet

- Geliştirmede JIT (hot reload), yayında AOT (hızlı başlangıç); web'de JavaScript ya da WebAssembly.
- `final` bir kez atanır, `const` derleme zamanında bilinir ve derinlemesine değişmezdir.
- Tipler varsayılan olarak null olamaz; `?`, `?.`, `??` ile çalışın, `!` ve `late`'i az kullanın.
- Her sınıf bir arayüzdür; davranış paylaşmak için mixin, kapalı durum kümeleri için sealed sınıf ve eksiksiz `switch`.
- Future tek değer, Stream değer dizisidir; mikro görevler olay kuyruğundan önce çalışır.
- Isolate'lar bellek paylaşmaz, mesajlaşır; ağır işi `Isolate.run` ile ana isolate'tan uzaklaştırın.
