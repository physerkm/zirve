---
title: Layout, Responsive Design, and HTTP
summary: Flutter's layout rule and the basic layout widgets, overflow errors, responsive and adaptive design, theming, REST requests with http and Dio, JSON models, FutureBuilder, the repository layer, parsing in an isolate, and the differences between web and mobile.
---

Layout in Flutter isn't like CSS; it rests on a single rule, and once you understand that rule, every "why did it overflow?" and "why won't it expand?" question has an answer. In the second half of the lesson we bring data onto the screen: REST requests, JSON, and the loading/error/data states.

## The layout rule

> **Constraints go down, sizes go up, parent sets position.**

1. The parent gives the child **constraints** (`BoxConstraints`: minimum/maximum width and height).
2. The child chooses its own size **within** those constraints and reports it upward.
3. The parent decides **where** to place the child. The child doesn't know its own position.

The result: a widget can't be any size it wants, only a size its constraints allow.

```dart
// At the root, the screen gives "tight" constraints: even though Container asks for 100x100, it fills the whole screen
Container(width: 100, height: 100, color: Colors.red)

// Center loosens the constraints: Container can now be 100x100
Center(child: Container(width: 100, height: 100, color: Colors.red))
```

## Basic layout widgets

| Widget | What it's for |
| --- | --- |
| `Container` | A convenience widget: `padding`, `margin`, `decoration`, `alignment`, size. If you need only one of these, use the more specific widget |
| `Padding` | Inner spacing only |
| `SizedBox` | A fixed size, or space between two widgets (`SizedBox(height: 16)`) |
| `Row` / `Column` | Horizontal / vertical arrangement. `mainAxisAlignment`, `crossAxisAlignment`, `mainAxisSize` |
| `Expanded` | Fills the **remaining space** in a Row/Column (proportioned with `flex`) |
| `Flexible` | Uses **at most** the remaining space; it can be smaller |
| `Stack` + `Positioned` | Overlapping (a badge, text over an image) |
| `Wrap` | Moves items that don't fit onto the next line (tags, chips) |

```dart
Row(
  children: [
    const CircleAvatar(child: Icon(Icons.person)),
    const SizedBox(width: 12),
    Expanded(                                  // the text takes the remaining width
      child: Text(user.bio, maxLines: 2, overflow: TextOverflow.ellipsis),
    ),
    IconButton(onPressed: onMore, icon: const Icon(Icons.more_vert)),
  ],
)
```

Row and Column give their non-`Expanded`/`Flexible` children **unbounded** constraints along the main axis: "as much as you want". Most overflow errors come from this.

## Scrolling

- `SingleChildScrollView`: for a small amount of fixed content (a form). It builds all the content at once.
- `ListView(children: ...)`: for short lists; every item is built.
- **`ListView.builder`**: for long or infinite lists. It builds only the **visible** items (virtualization); it's the built-in counterpart of React's list virtualization libraries.
- `GridView.builder`, `ListView.separated`: grids and lists with separators.
- `CustomScrollView` + **slivers**: different parts that scroll together (a collapsing `SliverAppBar`, followed by a `SliverList`, followed by a `SliverGrid`).

```dart
ListView.builder(
  itemCount: products.length,
  itemBuilder: (context, index) => ProductTile(
    key: ValueKey(products[index].id),
    product: products[index],
  ),
)
```

## Overflow errors and their fixes

| Error | Cause | Fix |
| --- | --- | --- |
| "A RenderFlex overflowed by N pixels" (yellow-and-black stripes) | The children of a Row/Column don't fit | Wrap the long child in `Expanded`/`Flexible`, `TextOverflow.ellipsis`, `Wrap`, or scrolling |
| "Vertical viewport was given unbounded height" | A `ListView` inside a `Column`: the list gets unbounded height | Wrap the `ListView` in `Expanded` |
| A `TextField` inside a Row isn't drawn | A `TextField` can't choose a size with unbounded width | Wrap it in `Expanded` |
| The bottom overflows when the keyboard opens | The visible area shrank | Make the content scrollable |

`shrinkWrap: true` also fixes the second error, but because it makes the list measure all of its items, it's expensive for long lists.

## Responsive and adaptive design

- **Responsive:** the layout adapts to the **available space** (one column → two panes).
- **Adaptive:** the behavior adapts to the **platform and input** (mouse and keyboard, touch, iOS and Android conventions).

```dart
// Screen size: rebuilds only when the size changes
final width = MediaQuery.sizeOf(context).width;

// At the component level: decide based on the constraints from the parent (like a CSS container query)
LayoutBuilder(
  builder: (context, constraints) {
    if (constraints.maxWidth >= 840) return const ThreePaneLayout();
    if (constraints.maxWidth >= 600) return const TwoPaneLayout();
    return const SinglePaneLayout();
  },
)
```

- **`MediaQuery.sizeOf(context)`** is preferred over `MediaQuery.of(context).size`: a widget that reads with `of` is rebuilt on **any** change in MediaQuery (the keyboard, the text scale); `sizeOf` registers a dependency on the size only. Likewise, there are `paddingOf`, `viewInsetsOf` (the keyboard), and `orientationOf`.
- **Breakpoints:** Material 3's window size classes are a common starting point: below 600 is *compact* (a phone), 600–839 is *medium*, and 840 and above is *expanded*. A bottom `NavigationBar` on compact and a side `NavigationRail` on wider screens is a classic example.
- **Look at the space, not the device type:** instead of asking "is it a tablet?", decide based on width; split screen and desktop windows then work correctly.
- `OrientationBuilder` computes orientation from the aspect ratio of **the space the parent provides**, not from the device; for the device orientation, use `MediaQuery.orientationOf`.
- **`SafeArea`** keeps content from going under the notch, the status bar, and system bars.
- For grids, instead of computing the column count by hand, `SliverGridDelegateWithMaxCrossAxisExtent(maxCrossAxisExtent: 240)` determines the column count from the width by itself.
- **Adapting to the platform:** read the `TargetPlatform` with `Theme.of(context).platform`; `Platform.isIOS` from `dart:io` doesn't work on the web (use `kIsWeb` for the web). Constructors such as `Switch.adaptive` and `CircularProgressIndicator.adaptive()` choose the look that suits the platform. On desktop and the web, the mouse cursor, hover, keyboard shortcuts, and scrollbars are also part of adaptation.

## Theming

```dart
MaterialApp(
  theme: ThemeData(colorScheme: ColorScheme.fromSeed(seedColor: Colors.teal)),
  darkTheme: ThemeData(
    colorScheme: ColorScheme.fromSeed(seedColor: Colors.teal, brightness: Brightness.dark),
  ),
  themeMode: ThemeMode.system,
  home: const HomePage(),
);

// Usage: a role from the theme, not a hard-coded color
final theme = Theme.of(context);
Text('Siparişler', style: theme.textTheme.titleLarge);
Container(color: theme.colorScheme.primaryContainer);
```

In current Flutter, Material 3 is the default. `ColorScheme.fromSeed` generates a harmonious palette from a single color. Reading colors and text styles from the theme instead of embedding them in widgets lets you manage dark mode and brand changes in one place; for your own design tokens, use `ThemeExtension`.

## REST requests and JSON

A model class turns JSON into a **typed** object; `jsonDecode` gives you only `dynamic` (`Map<String, dynamic>` / `List<dynamic>`).

```dart
class Product {
  const Product({required this.id, required this.name, required this.price});
  final int id;
  final String name;
  final double price;

  factory Product.fromJson(Map<String, dynamic> json) => switch (json) {
    {'id': int id, 'name': String name, 'price': num price} =>
      Product(id: id, name: name, price: price.toDouble()),  // in JSON, 10 is an int
    _ => throw FormatException('Geçersiz ürün: $json'),
  };

  Map<String, dynamic> toJson() => {'id': id, 'name': name, 'price': price};
}
```

As the number of models grows, **json_serializable** generates the code instead of you writing it by hand: you add `@JsonSerializable()` and `part 'product.g.dart';` to the class, point `fromJson`/`toJson` at the generated `_$ProductFromJson` functions, and run `dart run build_runner build`. The `freezed` package is also common for immutable models and `copyWith`.

Separate requests from widgets and gather them in a **repository** class. The UI doesn't know about HTTP, a fake repository can be supplied in tests, and error mapping and caching live in one place:

```dart
class ProductRepository {
  ProductRepository(this._client);
  final http.Client _client;                  // a fake client can be supplied in tests

  Future<List<Product>> fetchAll() async {
    final uri = Uri.https('api.example.com', '/products');
    try {
      final response = await _client
          .get(uri, headers: {'Accept': 'application/json'})
          .timeout(const Duration(seconds: 10));

      if (response.statusCode != 200) {       // the http package does NOT THROW on 4xx/5xx
        throw ApiFailure('Sunucu hatası: ${response.statusCode}');
      }
      return await compute(parseProducts, response.body);   // heavy parsing in a separate isolate
    } on TimeoutException {
      throw const ApiFailure('Sunucu yanıt vermedi');
    } on http.ClientException catch (e) {
      throw ApiFailure('Bağlantı hatası: ${e.message}');
    }
  }
}

// A top-level function: safe to send to an isolate
List<Product> parseProducts(String body) => (jsonDecode(body) as List<dynamic>)
    .map((item) => Product.fromJson(item as Map<String, dynamic>))
    .toList();
```

- `.timeout` releases whoever is waiting on the Future but **doesn't cancel the request**.
- Parsing large JSON on the main isolate exceeds the frame budget (about 16 ms at 60 Hz) and causes jank; `compute` or `Isolate.run` moves it to a separate isolate. It's unnecessary for small responses: sending data to an isolate has a cost too.
- `SocketException` belongs to `dart:io` and doesn't exist on the web; platform-independent code catches `http.ClientException`.

### Dio

**Dio** is a richer HTTP client: base URL and timeout settings, **interceptors** (auth header, logging, retries), real cancellation with `CancelToken`, and automatic JSON decoding.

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
  final product = Product.fromJson(response.data!);   // data is already decoded
} on DioException catch (e) {
  // e.type: connectionTimeout, receiveTimeout, badResponse (4xx/5xx), cancel, connectionError ...
}
```

`http` is small and sufficient; if you need interceptors, cancellation, and central configuration, Dio is preferred. Interceptors are the counterpart of C#'s `DelegatingHandler` or axios interceptors.

## FutureBuilder and StreamBuilder

```dart
class _ProductsPageState extends State<ProductsPage> {
  late Future<List<Product>> _products;

  @override
  void initState() {
    super.initState();
    _products = widget.repository.fetchAll();          // NOT inside build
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

The most common mistake is writing `future: repository.fetchAll()` and creating the Future **inside build**: every rebuild fires a new request and the screen keeps going back to "loading". Create the Future once, in `initState` (or in the state management layer).

`StreamBuilder` applies the same pattern to streams (a WebSocket, live prices, listening to a database); it rebuilds in the `ConnectionState.active` state as data arrives. In large apps these states are usually managed with Riverpod's `AsyncValue` or with Bloc states; the concept is the same: **loading, error, data** (and an empty list).

## Differences between Flutter web and mobile

- **CORS applies only on the web.** Because the browser makes the request, the server must allow it with the `Access-Control-Allow-Origin` header; this can't be fixed in Flutter code. The same request works fine on mobile.
- **`dart:io` doesn't exist on the web:** `File`, `Platform`, and `HttpClient` can't be used. `http` and Dio work on both.
- **There are no isolates:** on the web, `compute` runs on the main thread; consider moving heavy work to the server.
- **Initial load and SEO:** Flutter web draws the UI on a canvas and has to download the engine. It suits app-like products (dashboards, tools); it's weak for content-heavy, search-engine-focused sites.
- **URLs and the back button:** on the web, routes appear in the address bar; go_router becomes important here.
- **On mobile:** on Android, the `INTERNET` permission must be in the manifest for a release build; Android and iOS block unencrypted `http://` traffic by default. When reaching the development machine from the emulator, use `10.0.2.2` instead of `localhost` on Android.
- **On both:** an API key inside the app package isn't secret; perform secret operations through your own server.

## Asked in interviews

- **"How does layout work in Flutter?"** Constraints go down, sizes go up, parent sets position. This rule explains overflow and "unbounded" errors.
- **"What's the difference between `Expanded` and `Flexible`?"** `Expanded` must fill the remaining space (tight); `Flexible` uses at most that much and can stay smaller (loose).
- **"Why is `MediaQuery.sizeOf` better than `MediaQuery.of(context).size`?"** It registers a dependency on the size only; there are no unnecessary rebuilds when the keyboard or the text scale changes.
- **"The app works on mobile, but requests fail on the web. Why?"** Most likely CORS; it must be allowed on the server side.
- **"Why does FutureBuilder keep showing loading?"** The Future is created inside build; move it to `initState`.
- **"A large JSON response freezes the UI. What do you do?"** I move the parsing to a separate isolate with `compute`/`Isolate.run` and, if possible, shrink the response with pagination.

## Summary

- Constraints go down, sizes go up, the parent sets position; Row/Column give unbounded constraints along the main axis.
- `Expanded` for the remaining space, `ListView.builder` for long lists; fix overflow with ellipsis, `Wrap`, or scrolling.
- For responsiveness, use `MediaQuery.sizeOf` and `LayoutBuilder`; decide based on the available space, not the device type.
- Read colors and text styles from the theme; Material 3 is the default.
- Gather requests in a repository layer, handle status codes and timeouts, and turn JSON into typed models.
- Create the Future outside build; show all of the loading, error, empty, and data states.
- On the web, CORS, the absence of `dart:io`, and the absence of isolates are the most important differences.
