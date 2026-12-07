---
title: Widgets and State
summary: Flutter's widget, element, and render object trees; StatelessWidget and StatefulWidget, the State lifecycle, Keys, InheritedWidget, state management options, navigation, hot reload, and widget tests.
---

Flutter interviews have a question much like React's: **when and how is the screen redrawn?** The answer comes from understanding the three trees, the `build` method, and the State lifecycle. If you know React, most of the model will feel familiar.

## Architecture: Flutter draws every pixel itself

Flutter **doesn't use** the platform's native buttons and lists. The framework, written in Dart, produces a scene; the **engine**, written in C++, draws it with its own graphics layer (Impeller, formerly Skia); and the platform-specific **embedder** provides the window, input, and lifecycle. The result: the same look on every platform and pixel-level control; the cost is that imitating the platform's look is your job.

There are three trees in the framework:

| Tree | What it is | Lifetime |
| --- | --- | --- |
| **Widget** | An immutable **description** of the UI (configuration) | Recreated on every `build`; cheap |
| **Element** | The widget's **place** in the tree; holds the State and connects the widget to the render object | Long-lived; reused whenever possible |
| **RenderObject** | Layout, painting, and hit testing | Long-lived; expensive |

After a new `build`, Flutter compares the old and new widget with `Widget.canUpdate`: **if the `runtimeType` and `key` are the same**, the element is updated in place; otherwise the old subtree is discarded and a new one is built. This is the same logic as React's reconciliation.

## Everything is a widget

Buttons, text, padding, alignment, themes, gesture detectors: they're all widgets, and they combine through nested composition. There are two basic kinds:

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
    _count = widget.initial;                  // widget: access to the current configuration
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

- A **StatelessWidget** depends only on the parameters it receives and on its context.
- A **StatefulWidget** is two classes: the widget is immutable and recreated often; the **State** object is tied to the element and **lives on** across rebuilds.

## The State lifecycle

| Method | When | What to do |
| --- | --- | --- |
| `initState` | Once, when the element is inserted into the tree | Create controllers, subscribe, start the first data request. Call `super.initState()` first |
| `didChangeDependencies` | Right after `initState`, and whenever an InheritedWidget it depends on changes | Context-dependent setup such as `Theme.of` or `MediaQuery` |
| `build` | Often | Describe the UI; nothing else |
| `didUpdateWidget(old)` | When the parent provides a new widget of the same type and key | Compare `old` with `widget` and resubscribe if needed |
| `dispose` | When the element is permanently removed | Close controllers, subscriptions, and timers. Call `super.dispose()` last |

InheritedWidget lookups such as `Theme.of(context)` can't be made inside `initState`; they belong in `didChangeDependencies` or `build`. `AnimationController`, `TextEditingController`, and `StreamSubscription` objects that aren't disposed are the most common memory leaks.

After asynchronous work, the widget may have left the screen:

```dart
Future<void> _save() async {
  await repository.save(_form);
  if (!mounted) return;                       // don't use context if it was removed in the meantime
  Navigator.of(context).pop();
}
```

## build and setState

`build` is called: after `initState`, after `setState`, after `didUpdateWidget`, when an InheritedWidget it depends on changes, and when the parent is rebuilt and provides a new widget. It can be called as often as 60 times a second, so it must be **pure and fast**: don't make network requests, create Futures, or set up controllers inside it.

`setState(fn)` runs the callback **synchronously**, marks the element as "dirty", and schedules `build` for the next frame. The difference from React: the State object is mutable and you change its field directly; there is no snapshot. Calling `setState` after `dispose` is an error.

### Performance: const and small widgets

- **`const` widgets** become a single instance at compile time. If the new widget is **the same instance** as the old one, Flutter doesn't rebuild that subtree. Write `const` at every opportunity, as in `const Text('Başlık')` and `const SizedBox(height: 8)`; lint rules will remind you.
- **Push state down:** call `setState` in the small part that changes, not at the top of the screen.
- Split large `build` methods into **separate widget classes, not helper methods**: a class gets its own element, can be `const`, and isn't needlessly rebuilt along with its parent.

## Keys

A Key does the same job as React's `key`: it makes sure elements **match the right widget** across rebuilds. Without keys, matching is done by **type and position**.

When a list of stateful items is reordered without keys, the elements stay in place and attach to the new widgets: **the State stays on the wrong row** (a checked box or typed text moves to another item). The fix is to use the item's stable identity as the key:

```dart
Column(
  children: [
    for (final todo in todos)
      TodoTile(key: ValueKey(todo.id), todo: todo),   // identity, not index
  ],
)
```

- `ValueKey` / `ObjectKey`: unique among siblings, based on a value or on object identity.
- `UniqueKey`: new every time; for forcing a widget to be rebuilt from scratch.
- `GlobalKey`: unique across the whole app; lets you reach a State from elsewhere. The best-known use is `GlobalKey<FormState>` with `_formKey.currentState!.validate()`. It's expensive; don't use it unless you need it.

## BuildContext and InheritedWidget

`BuildContext` is the widget's **element in the tree** itself. Calls such as `Theme.of(context)` and `Navigator.of(context)` search **upward** from that position. A common mistake: calling `Scaffold.of(context)` with the context of the widget that creates the `Scaffold`; that context is **above** the Scaffold. The fix is a `Builder` or a separate widget.

An **InheritedWidget** carries data down the tree efficiently; it's the counterpart of React's Context.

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

`dependOnInheritedWidgetOfExactType` registers a dependency: when the value changes and `updateShouldNotify` returns true, **only the dependent widgets** are rebuilt.

## State management

| Option | When | React counterpart |
| --- | --- | --- |
| `setState` | Ephemeral state owned by one widget (a tab, a form field) | `useState` |
| Lifting state up + callbacks | Two siblings share the same data | Lifting state up |
| `ValueNotifier`, `ChangeNotifier` | A simple shared model, without extra packages | A small store |
| InheritedWidget | Data down the tree; the foundation of most packages | Context |
| **Provider** | A widespread, simple solution that makes InheritedWidget easier | Context + `useContext` |
| **Riverpod** | Compile-time safe, not tied to `BuildContext`; strong for async data and caching | A mix of Jotai + TanStack Query |
| **Bloc / Cubit** | Event → state flow; large teams, traceability, testing | Redux / `useReducer` |

```dart
// Provider: a ChangeNotifier-based model
class CartModel extends ChangeNotifier {
  final _items = <Item>[];
  List<Item> get items => List.unmodifiable(_items);
  void add(Item item) {
    _items.add(item);
    notifyListeners();                        // rebuild the listeners
  }
}

ChangeNotifierProvider(create: (_) => CartModel(), child: const App());
final count = context.watch<CartModel>().items.length;   // inside build: rebuilds on change
context.read<CartModel>().add(item);                     // in an event handler: doesn't listen

// Cubit: methods emit a new state
class CounterCubit extends Cubit<int> {
  CounterCubit() : super(0);
  void increment() => emit(state + 1);
}
BlocBuilder<CounterCubit, int>(builder: (context, count) => Text('$count'));
```

Rule of thumb: `setState` for ephemeral state; for shared app state, **one** solution chosen by the team. In an interview, the right answer to "which is best?" is to say it depends on scale and team, and to explain the trade-offs.

## Navigation

The imperative API works like a stack:

```dart
final result = await Navigator.of(context).push<bool>(
  MaterialPageRoute(builder: (_) => const EditPage()),
);
Navigator.of(context).pop(true);              // returns a result from inside EditPage
```

Deep links, URLs on the web, and the browser back button require the declarative **Router API** (Navigator 2.0); since using it directly is cumbersome, the **go_router** package, maintained by the Flutter team, is widespread:

```dart
final router = GoRouter(routes: [
  GoRoute(path: '/', builder: (context, state) => const HomePage()),
  GoRoute(
    path: '/products/:id',
    builder: (context, state) => ProductPage(id: state.pathParameters['id']!),
  ),
]);

MaterialApp.router(routerConfig: router);
context.go('/products/42');                   // builds the stack from the URL; push adds to the stack
```

To block the back button, use `PopScope` instead of the deprecated `WillPopScope`: `PopScope(canPop: false, onPopInvokedWithResult: (didPop, result) { ... })`.

## Project structure and pubspec.yaml

Code lives under `lib/` (`main.dart` is the entry point) and tests under `test/`; folders such as `android/`, `ios/`, and `web/` are the platform projects. Dependencies are declared in `pubspec.yaml` (the versions are examples):

```yaml
name: magaza
publish_to: none
version: 1.0.0+1            # version name + build number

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
flutter pub add go_router    # adds a dependency and updates pubspec.yaml
flutter pub get              # resolves and downloads dependencies and writes pubspec.lock
```

In apps, `pubspec.lock` is committed to version control (like `package-lock.json` in npm).

## Hot reload and hot restart

| | Hot reload | Hot restart |
| --- | --- | --- |
| What it does | Injects the changed code into the running VM and rebuilds the tree | Starts the Dart app over from scratch |
| State | **Preserved** | Reset |
| `main()` / `initState` | Don't run again | Run |
| Where it's not enough | Global and static initializers, changes inside `main`, some type changes | Native code and plugin changes: a full rebuild is needed |

## Widget tests

```dart
testWidgets('sayaç artar', (tester) async {
  await tester.pumpWidget(const MaterialApp(home: Counter()));

  expect(find.text('0'), findsOneWidget);

  await tester.tap(find.byType(TextButton));
  await tester.pump();                        // advance one frame; pumpAndSettle for animations

  expect(find.text('1'), findsOneWidget);
});
```

Widget tests run quickly, without a real device. Unit tests are used for pure logic, and the `integration_test` package for end-to-end flows on a real device.

## Asked in interviews

- **"What's the difference between a Widget, an Element, and a RenderObject?"** A widget is an immutable description; an element is the long-lived place in the tree and holds the State; a render object does layout and painting. Because widgets are cheap, they can be recreated constantly.
- **"Why does a StatefulWidget keep its state in a separate State class?"** The widget is recreated on every build; for the state to survive across rebuilds, it needs a long-lived object tied to the element.
- **"Why does state stay on the wrong row when a list is reordered?"** Without keys, elements match by type and position; give them a `ValueKey(id)`.
- **"What's the difference between `context.watch` and `context.read`?"** `watch` listens and is used inside build; `read` doesn't listen and is used in event handlers.
- **"The app is slow. What do you do?"** Measure with DevTools; `const` widgets, pushing state down, splitting large widgets, `ListView.builder` for long lists, moving heavy work to an isolate.

## Summary

- Flutter draws every pixel with its own engine; the widget is the description, the element is the long-lived place, and the render object is layout and painting.
- If the type and key are the same, the element is reused; in lists, use the stable identity as a `ValueKey`.
- Set things up in `initState`, close them in `dispose`; check `mounted` after async work.
- `build` must be pure and fast; `const` and small widgets prevent unnecessary rebuilds.
- InheritedWidget is the counterpart of Context; Provider and Bloc are built on top of it, while Riverpod works independently of `BuildContext`.
- Hot reload preserves State, hot restart resets it; native code changes require a full build.
