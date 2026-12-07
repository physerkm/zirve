---
title: Düzen, Responsive Tasarım ve HTTP
summary: Flutter'ın düzen kuralı ve temel düzen widget'ları, taşma hataları, responsive ve adaptive tasarım, tema, http ve Dio ile REST istekleri, JSON modelleri, FutureBuilder, depo katmanı, isolate'ta ayrıştırma ve web ile mobil farkları.
minutes: 24
level: intermediate
---

Flutter'da düzen CSS'e benzemez; tek bir kurala dayanır ve o kural anlaşılınca "neden taştı?", "neden genişlemiyor?" sorularının hepsi cevaplanır. Dersin ikinci yarısında ekrana veri getiriyoruz: REST istekleri, JSON ve yükleniyor/hata/veri durumları.

## Düzen kuralı

> **Kısıtlar aşağı iner, boyutlar yukarı çıkar, konumu üst belirler.**
> (Constraints go down, sizes go up, parent sets position.)

1. Üst widget, alt widget'a **kısıtları** (`BoxConstraints`: en az/en çok genişlik ve yükseklik) verir.
2. Alt widget bu kısıtlar **içinde** kendi boyutunu seçer ve yukarı bildirir.
3. Üst widget, alt widget'ı **nereye** koyacağına karar verir. Alt widget kendi konumunu bilmez.

Sonuç: bir widget istediği boyutta olamaz, yalnızca kısıtların izin verdiği boyutta olabilir.

```dart
// Kökte ekran "sıkı" (tight) kısıt verir: Container 100x100 istese de bütün ekranı kaplar
Container(width: 100, height: 100, color: Colors.red)

// Center kısıtları gevşetir (loose): Container artık 100x100 olabilir
Center(child: Container(width: 100, height: 100, color: Colors.red))
```

## Temel düzen widget'ları

| Widget | Ne işe yarar |
| --- | --- |
| `Container` | Kolaylık widget'ı: `padding`, `margin`, `decoration`, `alignment`, boyut. Yalnızca biri gerekiyorsa daha özel widget'ı kullanın |
| `Padding` | Yalnızca iç boşluk |
| `SizedBox` | Sabit boyut ya da iki widget arasında boşluk (`SizedBox(height: 16)`) |
| `Row` / `Column` | Yatay / dikey dizilim. `mainAxisAlignment`, `crossAxisAlignment`, `mainAxisSize` |
| `Expanded` | Row/Column'daki **kalan alanı** doldurur (`flex` ile oranlanır) |
| `Flexible` | Kalan alanı **en fazla** o kadar kullanır; daha küçük olabilir |
| `Stack` + `Positioned` | Üst üste bindirme (rozet, resim üstü metin) |
| `Wrap` | Sığmayan öğeleri alt satıra geçirir (etiketler, çipler) |

```dart
Row(
  children: [
    const CircleAvatar(child: Icon(Icons.person)),
    const SizedBox(width: 12),
    Expanded(                                  // kalan genişliği metin alır
      child: Text(user.bio, maxLines: 2, overflow: TextOverflow.ellipsis),
    ),
    IconButton(onPressed: onMore, icon: const Icon(Icons.more_vert)),
  ],
)
```

Row ve Column, `Expanded`/`Flexible` olmayan çocuklarına ana eksende **sınırsız** (unbounded) kısıt verir: "ne kadar istiyorsan". Taşma hatalarının çoğu buradan çıkar.

## Kaydırma

- `SingleChildScrollView`: az ve sabit içerik (bir form) için. Bütün içeriği bir kerede kurar.
- `ListView(children: ...)`: kısa listeler için; bütün öğeler kurulur.
- **`ListView.builder`**: uzun ya da sonsuz listeler için. Yalnızca **görünen** öğeleri kurar (sanallaştırma); React'teki liste sanallaştırma kitaplıklarının yerleşik karşılığıdır.
- `GridView.builder`, `ListView.separated`: ızgara ve ayraçlı listeler.
- `CustomScrollView` + **sliver**'lar: birlikte kayan farklı parçalar (daralan `SliverAppBar`, ardından `SliverList`, ardından `SliverGrid`).

```dart
ListView.builder(
  itemCount: products.length,
  itemBuilder: (context, index) => ProductTile(
    key: ValueKey(products[index].id),
    product: products[index],
  ),
)
```

## Taşma hataları ve çözümleri

| Hata | Neden | Çözüm |
| --- | --- | --- |
| "A RenderFlex overflowed by N pixels" (sarı-siyah şerit) | Row/Column'daki çocuklar sığmıyor | Uzun çocuğu `Expanded`/`Flexible` ile sarmak, `TextOverflow.ellipsis`, `Wrap` ya da kaydırma |
| "Vertical viewport was given unbounded height" | `Column` içinde `ListView`: liste sınırsız yükseklik alıyor | `ListView`'ı `Expanded` ile sarmak |
| `TextField` Row içinde çizilmiyor | `TextField` sınırsız genişlikte boyut seçemez | `Expanded` ile sarmak |
| Klavye açılınca alt taraf taşıyor | Görünür alan küçüldü | İçeriği kaydırılabilir yapmak |

`shrinkWrap: true` de ikinci hatayı giderir ama listenin bütün öğelerini ölçtürdüğü için uzun listelerde pahalıdır.

## Responsive ve adaptive tasarım

- **Responsive:** düzen **kullanılabilir alana** uyar (tek sütun → iki panel).
- **Adaptive:** davranış **platforma ve girdiye** uyar (fare ve klavye, dokunma, iOS ve Android alışkanlıkları).

```dart
// Ekran boyutu: yalnızca boyut değişince yeniden build eder
final width = MediaQuery.sizeOf(context).width;

// Bileşen düzeyinde: üstün verdiği kısıtlara göre karar (CSS container query gibi)
LayoutBuilder(
  builder: (context, constraints) {
    if (constraints.maxWidth >= 840) return const ThreePaneLayout();
    if (constraints.maxWidth >= 600) return const TwoPaneLayout();
    return const SinglePaneLayout();
  },
)
```

- **`MediaQuery.sizeOf(context)`**, `MediaQuery.of(context).size` yerine tercih edilir: `of` ile okuyan widget, MediaQuery'deki **herhangi** bir değişiklikte (klavye, yazı ölçeği) yeniden build edilir; `sizeOf` yalnızca boyuta bağımlılık kaydeder. Aynı şekilde `paddingOf`, `viewInsetsOf` (klavye), `orientationOf` vardır.
- **Kırılma noktaları:** Material 3'ün pencere boyutu sınıfları yaygın bir başlangıçtır: 600'ün altı *compact* (telefon), 600–839 *medium*, 840 ve üstü *expanded*. Compact'te alt `NavigationBar`, daha genişte yan `NavigationRail` klasik bir örnektir.
- **Cihaz türüne değil, alana bakın:** "tablet mi?" diye sormak yerine genişliğe göre karar verin; bölünmüş ekran ve masaüstü pencereleri böylece doğru çalışır.
- `OrientationBuilder`, yönü cihazdan değil **üstün verdiği alanın** en-boy oranından hesaplar; cihaz yönü için `MediaQuery.orientationOf`.
- **`SafeArea`**, çentik, durum çubuğu ve sistem çubuklarının altına içerik girmesini önler.
- Izgaralarda sütun sayısını elle hesaplamak yerine `SliverGridDelegateWithMaxCrossAxisExtent(maxCrossAxisExtent: 240)` sütun sayısını genişliğe göre kendisi belirler.
- **Platforma uyarlama:** `Theme.of(context).platform` ile `TargetPlatform` okuyun; `dart:io`'daki `Platform.isIOS` web'de çalışmaz (web için `kIsWeb`). `Switch.adaptive`, `CircularProgressIndicator.adaptive()` gibi yapıcılar platforma uygun görünümü seçer. Masaüstü ve web'de fare imleci, üzerine gelme (hover), klavye kısayolları ve kaydırma çubuğu da adaptasyonun parçasıdır.

## Tema

```dart
MaterialApp(
  theme: ThemeData(colorScheme: ColorScheme.fromSeed(seedColor: Colors.teal)),
  darkTheme: ThemeData(
    colorScheme: ColorScheme.fromSeed(seedColor: Colors.teal, brightness: Brightness.dark),
  ),
  themeMode: ThemeMode.system,
  home: const HomePage(),
);

// Kullanım: sabit renk değil, temadaki rol
final theme = Theme.of(context);
Text('Siparişler', style: theme.textTheme.titleLarge);
Container(color: theme.colorScheme.primaryContainer);
```

Güncel Flutter'da Material 3 varsayılandır. `ColorScheme.fromSeed` tek renkten uyumlu bir palet üretir. Renkleri ve yazı stillerini widget'lara gömmek yerine temadan okumak, koyu tema ve marka değişikliğini tek yerden yönetmeyi sağlar; kendi tasarım belirteçleriniz için `ThemeExtension` kullanılır.

## REST istekleri ve JSON

Model sınıfı JSON'u **tipli** bir nesneye çevirir; `jsonDecode` yalnızca `dynamic` (`Map<String, dynamic>` / `List<dynamic>`) verir.

```dart
class Product {
  const Product({required this.id, required this.name, required this.price});
  final int id;
  final String name;
  final double price;

  factory Product.fromJson(Map<String, dynamic> json) => switch (json) {
    {'id': int id, 'name': String name, 'price': num price} =>
      Product(id: id, name: name, price: price.toDouble()),  // JSON'da 10 bir int'tir
    _ => throw FormatException('Geçersiz ürün: $json'),
  };

  Map<String, dynamic> toJson() => {'id': id, 'name': name, 'price': price};
}
```

Model sayısı artınca elle yazmak yerine **json_serializable** kod üretir: sınıfa `@JsonSerializable()` ve `part 'product.g.dart';` eklenir, `fromJson`/`toJson` üretilen `_$ProductFromJson` fonksiyonlarına yönlendirilir ve `dart run build_runner build` çalıştırılır. Değişmez modeller ve `copyWith` için `freezed` paketi de yaygındır.

İstekleri widget'lardan ayırıp bir **depo** (repository) sınıfında toplayın. Arayüz HTTP'yi bilmez, testte sahte depo verilir, hata eşleme ve önbellek tek yerde olur:

```dart
class ProductRepository {
  ProductRepository(this._client);
  final http.Client _client;                  // testte sahte istemci verilebilir

  Future<List<Product>> fetchAll() async {
    final uri = Uri.https('api.example.com', '/products');
    try {
      final response = await _client
          .get(uri, headers: {'Accept': 'application/json'})
          .timeout(const Duration(seconds: 10));

      if (response.statusCode != 200) {       // http paketi 4xx/5xx'te hata FIRLATMAZ
        throw ApiFailure('Sunucu hatası: ${response.statusCode}');
      }
      return await compute(parseProducts, response.body);   // ağır ayrıştırma ayrı isolate'ta
    } on TimeoutException {
      throw const ApiFailure('Sunucu yanıt vermedi');
    } on http.ClientException catch (e) {
      throw ApiFailure('Bağlantı hatası: ${e.message}');
    }
  }
}

// Üst düzey fonksiyon: isolate'a gönderilmesi güvenli
List<Product> parseProducts(String body) => (jsonDecode(body) as List<dynamic>)
    .map((item) => Product.fromJson(item as Map<String, dynamic>))
    .toList();
```

- `.timeout` Future'ı bekleyeni serbest bırakır ama **isteği iptal etmez**.
- Büyük JSON'u ana isolate'ta ayrıştırmak kare süresini (60 Hz'de yaklaşık 16 ms) aşıp takılmaya yol açar; `compute` ya da `Isolate.run` bunu ayrı isolate'a taşır. Küçük yanıtlar için gereksizdir: isolate'a veri göndermenin de maliyeti vardır.
- `SocketException` `dart:io`'ya aittir ve web'de yoktur; platformdan bağımsız kod `http.ClientException` yakalar.

### Dio

**Dio**, daha zengin bir HTTP istemcisidir: temel URL ve zaman aşımı ayarları, **interceptor**'lar (kimlik doğrulama başlığı, loglama, yeniden deneme), `CancelToken` ile gerçek iptal ve otomatik JSON çözme.

```dart
final dio = Dio(BaseOptions(
  baseUrl: 'https://api.example.com',
  connectTimeout: const Duration(seconds: 5),
  receiveTimeout: const Duration(seconds: 10),
));

dio.interceptors.add(InterceptorsWrapper(
  onRequest: (options, handler) {
    options.headers['Authorization'] = 'Bearer ${auth.token}';
    handler.next(options);
  },
));

try {
  final response = await dio.get<Map<String, dynamic>>('/products/42');
  final product = Product.fromJson(response.data!);   // data zaten çözülmüş
} on DioException catch (e) {
  // e.type: connectionTimeout, receiveTimeout, badResponse (4xx/5xx), cancel, connectionError ...
}
```

`http` küçük ve yeterlidir; interceptor, iptal ve merkezi yapılandırma gerekiyorsa Dio tercih edilir. Interceptor'lar, C#'taki `DelegatingHandler` ya da axios interceptor'larının karşılığıdır.

## FutureBuilder ve StreamBuilder

```dart
class _ProductsPageState extends State<ProductsPage> {
  late Future<List<Product>> _products;

  @override
  void initState() {
    super.initState();
    _products = widget.repository.fetchAll();          // build içinde DEĞİL
  }

  void _retry() => setState(() => _products = widget.repository.fetchAll());

  @override
  Widget build(BuildContext context) {
    return FutureBuilder<List<Product>>(
      future: _products,
      builder: (context, snapshot) {
        if (snapshot.connectionState != ConnectionState.done) {
          return const Center(child: CircularProgressIndicator());
        }
        if (snapshot.hasError) {
          return ErrorView(message: '${snapshot.error}', onRetry: _retry);
        }
        final products = snapshot.requireData;
        if (products.isEmpty) return const Center(child: Text('Ürün yok'));
        return ProductList(products: products);
      },
    );
  }
}
```

En sık hata, `future: repository.fetchAll()` yazıp Future'ı **build içinde** oluşturmaktır: her rebuild yeni bir istek atar ve ekran sürekli "yükleniyor"a döner. Future'ı `initState`'te (ya da durum yönetimi katmanında) bir kez oluşturun.

`StreamBuilder` aynı kalıbı akışlar için uygular (WebSocket, canlı fiyat, veritabanı dinleme); veri geldikçe `ConnectionState.active` durumunda yeniden build eder. Büyük uygulamalarda bu durumlar çoğunlukla Riverpod'un `AsyncValue`'su ya da Bloc durumları ile yönetilir; kavram aynıdır: **yükleniyor, hata, veri** (ve boş liste).

## Flutter web ve mobil farkları

- **CORS yalnızca web'de geçerlidir.** İsteği tarayıcı attığı için sunucu `Access-Control-Allow-Origin` başlığıyla izin vermelidir; bu, Flutter kodunda çözülemez. Aynı istek mobilde sorunsuz çalışır.
- **`dart:io` web'de yoktur:** `File`, `Platform`, `HttpClient` kullanılamaz. `http` ve Dio iki tarafta da çalışır.
- **Isolate yoktur:** web'de `compute` ana thread'de çalışır; ağır işi sunucuya taşımayı düşünün.
- **İlk yükleme ve SEO:** Flutter web, arayüzü canvas üzerinde çizer ve motoru indirmesi gerekir. Uygulama türü (panel, araç) için uygundur; içerik ve arama motoru odaklı sitelerde zayıftır.
- **URL ve geri tuşu:** web'de rotalar adres çubuğunda görünür; go_router burada önem kazanır.
- **Mobilde:** Android'de yayın derlemesi için `INTERNET` izni manifest'te bulunmalıdır; Android ve iOS varsayılan olarak şifresiz `http://` trafiğini engeller. Emülatörden geliştirme makinesine erişirken `localhost` yerine Android'de `10.0.2.2` kullanılır.
- **Her iki tarafta:** uygulama paketindeki API anahtarı gizli değildir; gizli işlemleri kendi sunucunuz üzerinden yapın.

## Mülakatta sorulur

- **"Flutter'da düzen nasıl çalışır?"** Kısıtlar aşağı iner, boyutlar yukarı çıkar, konumu üst belirler. Taşma ve "unbounded" hatalarının açıklaması bu kuraldır.
- **"`Expanded` ile `Flexible` farkı?"** `Expanded` kalan alanı doldurmak zorundadır (sıkı); `Flexible` en fazla o kadar kullanır, daha küçük kalabilir (gevşek).
- **"`MediaQuery.sizeOf` neden `MediaQuery.of(context).size`'tan iyi?"** Yalnızca boyuta bağımlılık kaydeder; klavye ya da yazı ölçeği değişince gereksiz rebuild olmaz.
- **"Uygulama mobilde çalışıyor, web'de istekler başarısız. Neden?"** Büyük ihtimalle CORS; sunucu tarafında izin verilmelidir.
- **"FutureBuilder neden sürekli yükleniyor gösteriyor?"** Future build içinde oluşturuluyor; `initState`'e taşıyın.
- **"Büyük bir JSON yanıtı arayüzü takıyor. Ne yaparsınız?"** Ayrıştırmayı `compute`/`Isolate.run` ile ayrı isolate'a taşırım, mümkünse sayfalama ile yanıtı küçültürüm.

## Özet

- Kısıtlar aşağı, boyutlar yukarı, konumu üst belirler; Row/Column ana eksende sınırsız kısıt verir.
- Kalan alan için `Expanded`, uzun listeler için `ListView.builder`; taşmayı ellipsis, `Wrap` ya da kaydırma ile çözün.
- Responsive için `MediaQuery.sizeOf` ve `LayoutBuilder`; cihaz türüne değil, kullanılabilir alana göre karar verin.
- Renkleri ve yazı stillerini temadan okuyun; Material 3 varsayılandır.
- İstekleri depo katmanında toplayın, durum kodlarını ve zaman aşımını ele alın, JSON'u tipli modellere çevirin.
- Future'ı build dışında oluşturun; yükleniyor, hata, boş ve veri durumlarının hepsini gösterin.
- Web'de CORS, `dart:io` yokluğu ve isolate yokluğu en önemli farklardır.
