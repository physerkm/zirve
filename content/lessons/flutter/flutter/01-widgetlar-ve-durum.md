---
title: Widget'lar ve Durum
summary: Flutter'ın widget, element ve render object ağaçları; StatelessWidget ve StatefulWidget, State yaşam döngüsü, Key'ler, InheritedWidget, durum yönetimi seçenekleri, navigasyon, hot reload ve widget testleri.
minutes: 24
level: intermediate
---

Flutter mülakatlarında React'tekine benzer bir soru vardır: **ekran ne zaman ve nasıl yeniden çizilir?** Cevap üç ağacı, `build` metodunu ve State'in yaşam döngüsünü anlamaktan geçer. React biliyorsanız modelin büyük kısmı tanıdık gelecek.

## Mimari: Flutter her pikseli kendisi çizer

Flutter, platformun yerel düğmelerini ve listelerini **kullanmaz**. Dart ile yazılmış framework bir sahne üretir, C++ ile yazılmış **motor** (engine) bunu kendi grafik katmanıyla (Impeller, eskiden Skia) çizer, platforma özgü **embedder** ise pencereyi, girdiyi ve yaşam döngüsünü sağlar. Sonuç: her platformda aynı görünüm ve piksel düzeyinde kontrol; bedeli ise platform görünümünü taklit etmenin sizin işiniz olmasıdır.

Framework'te üç ağaç vardır:

| Ağaç | Nedir | Ömrü |
| --- | --- | --- |
| **Widget** | Arayüzün değişmez **tarifi** (yapılandırma) | Her `build`'de yeniden oluşturulur; ucuzdur |
| **Element** | Widget'ın ağaçtaki **yeri**; State'i tutar, widget ile render object'i bağlar | Kalıcı; mümkün olduğunca yeniden kullanılır |
| **RenderObject** | Düzen (layout), boyama ve dokunma testi | Kalıcı; pahalıdır |

Yeni bir `build` sonrası Flutter, eski ve yeni widget'ı `Widget.canUpdate` ile karşılaştırır: **`runtimeType` ve `key` aynıysa** element yerinde güncellenir; değilse eski alt ağaç atılır ve yenisi kurulur. Bu, React'in uzlaştırma (reconciliation) mantığının aynısıdır.

## Her şey widget

Düğme, metin, kenar boşluğu, hizalama, tema, hareket algılayıcı: hepsi widget'tır ve iç içe kompozisyonla birleşir. İki temel tür vardır:

```dart
class Greeting extends StatelessWidget {
  const Greeting({super.key, required this.name});
  final String name;

  @override
  Widget build(BuildContext context) => Text('Merhaba, $name');
}

class Counter extends StatefulWidget {
  const Counter({super.key, this.initial = 0});
  final int initial;

  @override
  State<Counter> createState() => _CounterState();
}

class _CounterState extends State<Counter> {
  late int _count;

  @override
  void initState() {
    super.initState();
    _count = widget.initial;                  // widget: güncel yapılandırmaya erişim
  }

  @override
  Widget build(BuildContext context) {
    return TextButton(
      onPressed: () => setState(() => _count++),
      child: Text('$_count'),
    );
  }
}
```

- **StatelessWidget** yalnızca aldığı parametrelere ve bağlama dayanır.
- **StatefulWidget** iki sınıftır: widget değişmezdir ve sık yeniden oluşturulur; **State** nesnesi element'e bağlıdır ve rebuild'ler arasında **yaşamaya devam eder**.

## State yaşam döngüsü

| Metot | Ne zaman | Ne yapılır |
| --- | --- | --- |
| `initState` | Bir kez, element ağaca eklenince | Controller oluşturma, abonelik, ilk veri isteğini başlatma. Önce `super.initState()` |
| `didChangeDependencies` | `initState`'ten hemen sonra ve bağımlı olunan bir InheritedWidget değişince | `Theme.of`, `MediaQuery` gibi bağlama dayalı hazırlık |
| `build` | Sık sık | Arayüzü tarif etmek; başka bir şey değil |
| `didUpdateWidget(old)` | Üst widget aynı tür ve key ile yeni bir widget verince | `old` ile `widget`'ı karşılaştırıp gerekirse yeniden abone olmak |
| `dispose` | Element kalıcı olarak kaldırılınca | Controller, abonelik ve zamanlayıcıları kapatmak. En sonda `super.dispose()` |

`initState` içinde `Theme.of(context)` gibi InheritedWidget aramaları yapılamaz; bunlar `didChangeDependencies` ya da `build` içindir. `dispose` edilmeyen `AnimationController`, `TextEditingController` ve `StreamSubscription` en sık görülen bellek sızıntılarıdır.

Asenkron bir işten sonra widget ekrandan kalkmış olabilir:

```dart
Future<void> _save() async {
  await repository.save(_form);
  if (!mounted) return;                       // bu arada kaldırıldıysa context kullanma
  Navigator.of(context).pop();
}
```

## build ve setState

`build` şu durumlarda çağrılır: `initState` sonrası, `setState` sonrası, `didUpdateWidget` sonrası, bağımlı olunan bir InheritedWidget değiştiğinde ve üst widget yeniden build edilip yeni bir widget verdiğinde. Saniyede 60 kez bile çağrılabilir; bu yüzden **saf ve hızlı** olmalıdır: içinde ağ isteği atmayın, Future oluşturmayın, controller kurmayın.

`setState(fn)` geri çağrıyı **eşzamanlı** çalıştırır, element'i "kirli" işaretler ve bir sonraki karede `build`'i planlar. React'ten farkı: State nesnesi değişebilirdir, alanı doğrudan değiştirirsiniz; bir anlık görüntü (snapshot) yoktur. `dispose` sonrası `setState` çağırmak hatadır.

### Performans: const ve küçük widget'lar

- **`const` widget'lar** derleme zamanında tek bir örnek olur. Yeni widget eskisiyle **aynı örnekse** Flutter o alt ağacı yeniden build etmez. `const Text('Başlık')`, `const SizedBox(height: 8)` gibi her fırsatta `const` yazın; lint kuralları bunu hatırlatır.
- **Durumu aşağı itin:** `setState`'i ekranın tepesinde değil, değişen küçük parçada çağırın.
- Büyük `build` metodlarını **yardımcı metodlara değil, ayrı widget sınıflarına** bölün: sınıfın kendi element'i olur, `const` olabilir ve üst widget'la birlikte gereksiz yere yeniden build edilmez.

## Key'ler

Key, React'teki `key` ile aynı işi görür: element'lerin rebuild'ler arasında **doğru widget'la eşleşmesini** sağlar. Key yoksa eşleştirme **tür ve sıraya** göre yapılır.

Durumlu (Stateful) öğelerden oluşan bir liste yeniden sıralandığında key yoksa, element'ler yerinde kalır ve yeni widget'lara bağlanır: **State yanlış satırda kalır** (işaretli kutu, yazılmış metin başka öğeye geçer). Çözüm, öğenin kararlı kimliğini key yapmaktır:

```dart
Column(
  children: [
    for (final todo in todos)
      TodoTile(key: ValueKey(todo.id), todo: todo),   // indeks değil, kimlik
  ],
)
```

- `ValueKey` / `ObjectKey`: kardeşler arasında benzersiz, değer ya da nesne kimliğine dayalı.
- `UniqueKey`: her seferinde yeni; widget'ı zorla yeniden kurmak için.
- `GlobalKey`: bütün uygulamada benzersizdir; başka yerden bir State'e erişmeyi sağlar. En bilinen kullanımı `GlobalKey<FormState>` ile `_formKey.currentState!.validate()`. Pahalıdır, gerekmedikçe kullanmayın.

## BuildContext ve InheritedWidget

`BuildContext`, widget'ın **ağaçtaki element'inin** kendisidir. `Theme.of(context)`, `Navigator.of(context)` gibi çağrılar bu konumdan **yukarı doğru** arama yapar. Sık hata: `Scaffold`'u oluşturan widget'ın kendi context'iyle `Scaffold.of(context)` çağırmak; o context Scaffold'un **üstündedir**. Çözüm bir `Builder` ya da ayrı bir widget.

**InheritedWidget**, veriyi ağacın aşağısına verimli biçimde taşır; React'teki Context'in karşılığıdır.

```dart
class AppSettings extends InheritedWidget {
  const AppSettings({super.key, required this.darkMode, required super.child});
  final bool darkMode;

  static AppSettings of(BuildContext context) {
    final result = context.dependOnInheritedWidgetOfExactType<AppSettings>();
    assert(result != null, 'Ağaçta AppSettings yok');
    return result!;
  }

  @override
  bool updateShouldNotify(AppSettings old) => darkMode != old.darkMode;
}
```

`dependOnInheritedWidgetOfExactType` bağımlılık kaydeder: değer değişip `updateShouldNotify` doğru dönünce **yalnızca bağımlı widget'lar** yeniden build edilir.

## Durum yönetimi

| Seçenek | Ne zaman | React karşılığı |
| --- | --- | --- |
| `setState` | Tek widget'a ait geçici durum (sekme, form alanı) | `useState` |
| Durumu yükseltmek + geri çağrı | İki kardeş aynı veriyi paylaşıyor | Lifting state up |
| `ValueNotifier`, `ChangeNotifier` | Basit paylaşılan model, ek paket istemeden | Küçük bir store |
| InheritedWidget | Ağacın aşağısına veri; çoğu paketin temeli | Context |
| **Provider** | InheritedWidget'ı kolaylaştıran, yaygın ve basit çözüm | Context + `useContext` |
| **Riverpod** | Derleme zamanı güvenli, `BuildContext`'e bağlı değil; asenkron veri ve önbellek için güçlü | Jotai + TanStack Query karışımı |
| **Bloc / Cubit** | Olay → durum akışı; büyük ekipler, izlenebilirlik, test | Redux / `useReducer` |

```dart
// Provider: ChangeNotifier tabanlı model
class CartModel extends ChangeNotifier {
  final _items = <Item>[];
  List<Item> get items => List.unmodifiable(_items);
  void add(Item item) {
    _items.add(item);
    notifyListeners();                        // dinleyenleri yeniden build et
  }
}

ChangeNotifierProvider(create: (_) => CartModel(), child: const App());
final count = context.watch<CartModel>().items.length;   // build içinde: değişince yeniden build
context.read<CartModel>().add(item);                     // olay işleyicide: dinlemez

// Cubit: metotlar yeni durum yayar
class CounterCubit extends Cubit<int> {
  CounterCubit() : super(0);
  void increment() => emit(state + 1);
}
BlocBuilder<CounterCubit, int>(builder: (context, count) => Text('$count'));
```

Pratik kural: geçici durum için `setState`; paylaşılan uygulama durumu için ekibin seçtiği **tek** bir çözüm. Mülakatta "en iyisi hangisi" sorusunun doğru cevabı ölçeğe ve ekibe göre değiştiğini söyleyip ödünleşimleri anlatmaktır.

## Navigasyon

Emir kipli (imperative) API, yığın mantığıyla çalışır:

```dart
final result = await Navigator.of(context).push<bool>(
  MaterialPageRoute(builder: (_) => const EditPage()),
);
Navigator.of(context).pop(true);              // EditPage içinden sonuç döndürür
```

Derin bağlantı (deep link), web'de URL ve tarayıcı geri tuşu için bildirimsel **Router API** (Navigator 2.0) gerekir; doğrudan kullanmak zahmetli olduğu için Flutter ekibinin bakımını yaptığı **go_router** paketi yaygındır:

```dart
final router = GoRouter(routes: [
  GoRoute(path: '/', builder: (context, state) => const HomePage()),
  GoRoute(
    path: '/products/:id',
    builder: (context, state) => ProductPage(id: state.pathParameters['id']!),
  ),
]);

MaterialApp.router(routerConfig: router);
context.go('/products/42');                   // yığını URL'ye göre kurar; push yığına ekler
```

Geri tuşunu engellemek için kullanımdan kaldırılmış (deprecated) `WillPopScope` yerine `PopScope` kullanılır: `PopScope(canPop: false, onPopInvokedWithResult: (didPop, result) { ... })`.

## Proje yapısı ve pubspec.yaml

Kod `lib/` altında (`main.dart` giriş noktası), testler `test/` altında; `android/`, `ios/`, `web/` gibi klasörler platform projeleridir. Bağımlılıklar `pubspec.yaml`'da tanımlanır (sürümler örnektir):

```yaml
name: magaza
publish_to: none
version: 1.0.0+1            # sürüm adı + derleme numarası

environment:
  sdk: ^3.5.0

dependencies:
  flutter:
    sdk: flutter
  http: ^1.2.0
  provider: ^6.1.0

dev_dependencies:
  flutter_test:
    sdk: flutter
  flutter_lints: ^5.0.0

flutter:
  uses-material-design: true
  assets:
    - assets/images/
```

```bash
flutter pub add go_router    # bağımlılık ekler ve pubspec.yaml'ı günceller
flutter pub get              # bağımlılıkları çözer, indirir ve pubspec.lock'u yazar
```

Uygulamalarda `pubspec.lock` sürüm kontrolüne eklenir (npm'deki `package-lock.json` gibi).

## Hot reload ve hot restart

| | Hot reload | Hot restart |
| --- | --- | --- |
| Ne yapar | Değişen kodu çalışan VM'e enjekte eder ve ağacı yeniden build eder | Dart uygulamasını baştan başlatır |
| State | **Korunur** | Sıfırlanır |
| `main()` / `initState` | Yeniden çalışmaz | Çalışır |
| Yetmediği yer | Global ve static başlangıç değerleri, `main` içindeki değişiklikler, bazı tip değişiklikleri | Yerel (native) kod ve eklenti değişiklikleri: tam yeniden derleme gerekir |

## Widget testleri

```dart
testWidgets('sayaç artar', (tester) async {
  await tester.pumpWidget(const MaterialApp(home: Counter()));

  expect(find.text('0'), findsOneWidget);

  await tester.tap(find.byType(TextButton));
  await tester.pump();                        // bir kare ilerlet; animasyonlar için pumpAndSettle

  expect(find.text('1'), findsOneWidget);
});
```

Widget testleri gerçek cihaz olmadan, hızlı çalışır. Saf mantık için birim testleri, gerçek cihazdaki uçtan uca akışlar için `integration_test` paketi kullanılır.

## Mülakatta sorulur

- **"Widget, Element ve RenderObject farkı nedir?"** Widget değişmez tariftir; Element ağaçtaki kalıcı yerdir ve State'i tutar; RenderObject düzeni ve boyamayı yapar. Widget'lar ucuz olduğu için sürekli yeniden oluşturulabilir.
- **"StatefulWidget'ta durum neden ayrı bir State sınıfında?"** Widget her build'de yeniden oluşturulur; durumun rebuild'ler arasında yaşaması için element'e bağlı kalıcı bir nesne gerekir.
- **"Liste yeniden sıralanınca durum neden yanlış satırda kalıyor?"** Key yoksa element'ler tür ve sıraya göre eşleşir; `ValueKey(id)` verin.
- **"`context.watch` ile `context.read` farkı?"** `watch` dinler ve build içinde kullanılır; `read` dinlemez, olay işleyicilerinde kullanılır.
- **"Uygulama yavaş, ne yaparsınız?"** DevTools ile ölçün; `const` widget'lar, durumu aşağı itmek, büyük widget'ları bölmek, uzun listeler için `ListView.builder`, ağır işi isolate'a taşımak.

## Özet

- Flutter her pikseli kendi motoruyla çizer; widget tarif, element kalıcı yer, render object düzen ve boyamadır.
- Tür ve key aynıysa element yeniden kullanılır; listelerde kararlı kimliği `ValueKey` yapın.
- `initState`'te kur, `dispose`'ta kapat; async işten sonra `mounted` denetleyin.
- `build` saf ve hızlı olmalı; `const` ve küçük widget'lar gereksiz rebuild'i önler.
- InheritedWidget, Context'in karşılığıdır; Provider ve Bloc onun üzerine kuruludur, Riverpod ise `BuildContext`'ten bağımsız çalışır.
- Hot reload State'i korur, hot restart sıfırlar; yerel kod değişikliği tam derleme ister.
