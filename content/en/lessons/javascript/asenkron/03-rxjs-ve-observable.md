---
title: RxJS and Observables
summary: How an Observable differs from a Promise, operators, when to choose switchMap, mergeMap, concatMap, or exhaustMap, combination operators, Subject types, cold and hot streams, subscription leaks, error handling, the search box example, and usage in Angular and React.
---

RxJS is a library that treats values arriving over time (clicks, keystrokes, WebSocket messages, HTTP responses) as **streams** and lets you combine them with operators. Because Angular's HTTP, forms, and routing APIs return Observables, RxJS comes up in almost every Angular job interview. The examples use the RxJS 7 API; operators are imported directly from the `'rxjs'` package.

## What is an Observable?

An Observable is a source of values that can produce **zero, one, or many values over time** and starts running only **when you subscribe** to it.

| | Single value | Multiple values |
| --- | --- | --- |
| Pull: the consumer asks | Function | Iterator |
| Push: the producer sends | Promise | **Observable** |

At its core an Observable is "a function that runs when you subscribe and returns a way to clean up". A library-free sketch shows the difference from a Promise:

```javascript
function interval$(ms) {
  return {
    subscribe(observer) {
      let count = 0;
      const id = setInterval(() => observer.next(count++), ms);
      return { unsubscribe: () => clearInterval(id) };
    },
  };
}

const promise = new Promise((resolve) => {
  console.log('Promise ran');                // runs as soon as the Promise is created
  resolve(42);
});

const ticks$ = interval$(100);               // nothing happens yet
console.log('before subscribing');

const subscription = ticks$.subscribe({ next: (value) => console.log('tick', value) });
setTimeout(() => subscription.unsubscribe(), 350);
// Promise ran
// before subscribing
// tick 0
// tick 1
// tick 2
```

| | Promise | Observable |
| --- | --- | --- |
| Number of values | Exactly one | Zero, one, or infinitely many |
| Start | **Eager**: runs when created | **Lazy**: runs when subscribed |
| Sharing | Every `then` gets the same result | By default each subscriber gets its own execution |
| Cancellation | None (`AbortController` separately for `fetch`) | `unsubscribe()` |
| Timing | Callbacks are always asynchronous | Can also emit synchronously |
| Transformation | `then` | A rich operator library |

## Observable, Observer, Subscription

```typescript
import { Observable } from 'rxjs';

const numbers$ = new Observable<number>((subscriber) => {
  subscriber.next(1);
  subscriber.next(2);
  subscriber.complete();
  subscriber.next(3);                          // ignored after complete
  return () => console.log('cleaned up');      // runs when the subscription ends
});

const subscription = numbers$.subscribe({      // Observer: next, error, complete
  next: (value) => console.log('value', value),
  error: (err) => console.error(err),
  complete: () => console.log('completed'),
});
// value 1, value 2, completed, cleaned up
```

The contract: zero or more `next` calls, followed by **at most one** `error` or `complete`. After either of those the stream is over. A **Subscription** represents the running subscription; `unsubscribe()` stops the producer and calls the cleanup function. The trailing `$` in a name is a common naming convention marking an Observable.

## Creation operators

```typescript
import { of, from, fromEvent, interval, timer } from 'rxjs';

of(1, 2, 3);                          // emits the given values synchronously and completes
from([1, 2, 3]);                      // from an array, an iterable, or a Promise
from(fetch('/api/users'));            // Promise → single-value Observable (fetch starts immediately; use defer for laziness)
fromEvent(button, 'click');           // DOM events; never completes
interval(1000);                       // 0, 1, 2, ... every second; never completes
timer(500);                           // emits 0 after 500 ms and completes
timer(0, 1000);                       // starts immediately, then every second
```

## pipe and operators

Operators are pure functions that take an Observable and return a new Observable. `pipe` chains them in order; the source doesn't change.

```typescript
import { interval, map, filter, tap, scan, take } from 'rxjs';

interval(100).pipe(
  map((n) => n + 1),
  filter((n) => n % 2 === 0),
  tap((n) => console.log('even:', n)),   // for side effects; doesn't change the value
  scan((sum, n) => sum + n, 0),           // like reduce, but emits the intermediate result at each step
  take(3),                                // completes after 3 values and unsubscribes from the source
).subscribe({ next: (total) => console.log('total:', total), complete: () => console.log('done') });
// even: 2, total: 2, even: 4, total: 6, even: 6, total: 12, done
```

Others that are used often in the sections below: `debounceTime(300)` emits the last value once values have settled for 300 ms; `distinctUntilChanged()` doesn't let through a value equal to the previous one; `takeUntil(notifier$)` completes when the notifier emits; `catchError` catches an error and substitutes an Observable; `retry` resubscribes to the source when an error arrives.

## Higher-order mapping: switchMap, mergeMap, concatMap, exhaustMap

When you want to send a request for every value, `map` produces a stream of Observables (`Observable<Observable<T>>`). The mapping operators subscribe to the inner Observables and gather their results into a single stream. The difference is what they do **when a new value arrives before the previous inner stream has finished**.

```typescript
import { of, timer, map, switchMap, mergeMap, concatMap, exhaustMap } from 'rxjs';

const request = (id: number) => timer(100).pipe(map(() => `response ${id}`));   // a request taking 100 ms

of(1, 2, 3).pipe(switchMap(request));    // response 3                                (earlier ones cancelled)
of(1, 2, 3).pipe(mergeMap(request));     // response 1, response 2, response 3 (~100 ms, in parallel)
of(1, 2, 3).pipe(concatMap(request));    // response 1, 2, 3 (at 100, 200, 300 ms; in order)
of(1, 2, 3).pipe(exhaustMap(request));   // response 1                                (new ones ignored)
```

| Operator | When a new value arrives | Typical use |
| --- | --- | --- |
| `switchMap` | **Cancels** the previous one and switches to the new one | Search box, loading data from a route parameter: only the latest result matters |
| `mergeMap` | Runs them all **in parallel**; order isn't guaranteed | Independent work (uploading several files); a concurrency limit with `mergeMap(fn, 3)` |
| `concatMap` | **Queues** them and runs them in order | Saves where order matters (autosave) |
| `exhaustMap` | **Ignores** new ones until the current one finishes | A double click on a login or payment button |

Careful: `switchMap` is dangerous for write requests; a cancelled `POST` may already have been processed on the server, and its response is lost.

## Combination operators

| Operator | When it emits | Example |
| --- | --- | --- |
| `combineLatest([a$, b$])` | After every source has emitted at least once, the latest value of all of them whenever **any** one changes | Filter + sort + page → list request |
| `forkJoin([a$, b$])` | **When all of them complete**, the last value of each, once | The counterpart of `Promise.all`: parallel requests for a page |
| `merge(a$, b$)` | Whenever any source emits, that value | Gathering events from different sources into one stream |
| `zip(a$, b$)` | When one value has arrived from each source, pairing them in order | Pairing the nth values of two streams |

If you put a stream that never completes (`interval`, `fromEvent`) into `forkJoin`, it never emits; and if one source completes without emitting a value, it completes without ever emitting. `combineLatest` and `forkJoin` also accept an object instead of an array: `forkJoin({ user: user$, orders: orders$ })`.

## Subject types

A Subject is both an Observable and an Observer: values are pushed with `next()`, and **the same** value goes to every subscriber (multicast).

| Type | What it gives a new subscriber | Use |
| --- | --- | --- |
| `Subject` | Nothing; only the values emitted after subscribing | Event bus |
| `BehaviorSubject(initial)` | **The current value** immediately; an initial value is required, read with `.value` | State: the signed-in user, the cart |
| `ReplaySubject(n)` | The last `n` values | Letting late subscribers see the history |
| `AsyncSubject` | Only the last value, when it completes | Rarely; a single-result computation |

```typescript
const count$ = new BehaviorSubject(0);
count$.subscribe((v) => console.log('A', v));
count$.next(1);
count$.subscribe((v) => console.log('B', v));   // immediately receives the current value
count$.next(2);
// A 0, A 1, B 1, A 2, B 2
```

In a service, keep the Subject private and expose a read-only stream with `asObservable()`; that way only the service can change the state.

## Cold and hot Observables

- **Cold:** the producer is created **anew** for each subscription. `HttpClient.get`, `interval`, and `of` are cold. Subscribing twice to the same HTTP Observable means **two requests**.
- **Hot:** the producer lives independently of subscriptions and shares its values. Subjects are hot.

To share a cold source, use `share()` (a single execution for all subscribers) or `shareReplay({ bufferSize: 1, refCount: true })` (which also gives late subscribers the last value). Without `refCount: true`, `shareReplay` stays subscribed to the source even after every subscriber has left; with an infinite source, that's a leak.

## Subscription leaks

`interval`, `fromEvent`, and Subjects don't complete on their own. If a component is destroyed but its subscription lives on, the callback keeps running, memory isn't freed, and one more subscription is added every time the component opens. Ways to prevent it:

- **The `async` pipe in Angular:** the template opens and closes the subscription; the cleanest way.
- **`takeUntilDestroyed()`** (Angular 16+, `@angular/core/rxjs-interop`) or the classic `takeUntil(this.destroy$)`. `takeUntil` must come **last** in the chain; a `switchMap` placed after it can leave an inner subscription open.
- `take(1)` or `first()` when you need a single value.
- `subscription.unsubscribe()` for manual subscriptions (in React, in the effect's cleanup function).

For example, in an Angular component's constructor: `interval(1000).pipe(switchMap(() => this.http.get<number>('/api/price')), takeUntilDestroyed()).subscribe(...)`. When the component is destroyed, the stream completes and any request in flight is cancelled too.

## Error handling

An error **terminates** the stream: after `error`, that subscription never emits again. `catchError` catches the error and substitutes an Observable; `retry` resubscribes to the source:

```typescript
http.get<Product[]>('/api/products').pipe(
  retry({ count: 3, delay: (_error, attempt) => timer(2 ** attempt * 500) }),   // exponential backoff
  catchError((error) => {
    console.error(error);
    return of([]);                             // a fallback value; or throwError(() => error)
  }),
);
```

In a long-lived stream (a search box), put `catchError` on the **inner** Observable. If it's placed on the outer stream, the whole stream completes at the first error and the search box never works again. The old `retryWhen` is deprecated; `retry({ delay })` is used instead.

## The classic example: a search box

The race condition we solved by hand in the [REST Requests and fetch](/tracks/javascript/rest-istekleri) lesson is a handful of operators in RxJS:

```typescript
import { fromEvent, map, debounceTime, distinctUntilChanged, filter, switchMap, catchError, of } from 'rxjs';
import { ajax } from 'rxjs/ajax';

const input = document.querySelector<HTMLInputElement>('#search')!;

const results$ = fromEvent(input, 'input').pipe(
  map(() => input.value.trim()),
  debounceTime(300),                         // not on every keystroke, but when typing pauses
  distinctUntilChanged(),                    // "java" → "javas" → "java": don't search the same term again
  filter((term) => term.length >= 2),
  switchMap((term) =>                        // cancel the previous request when a new term arrives
    ajax.getJSON<string[]>(`/api/search?q=${encodeURIComponent(term)}`).pipe(
      catchError(() => of([])),              // let an error affect only this request
    ),
  ),
);

results$.subscribe((items) => render(items));
```

When `switchMap` unsubscribes from the previous inner Observable, the `ajax` request is actually cancelled; the old response can never reach the screen.

## RxJS in Angular

`HttpClient` returns a cold Observable: no request goes out until you subscribe, it completes when the response arrives, and dropping the subscription cancels the request. In the template, the `async` pipe manages the subscription:

```typescript
@Component({
  selector: 'app-user',
  imports: [AsyncPipe],
  template: `@if (user$ | async; as user) { <h2>{{ user.name }}</h2> }`,
})
export class UserComponent {
  private http = inject(HttpClient);
  user$ = this.http.get<User>('/api/users/42');
}
```

In modern Angular, **signals** have come to the fore for component state; RxJS remains for events, HTTP, and streams over time. `toSignal(obs$)` and `toObservable(signal)` bridge the two. HTTP interceptors also work on Observables; they are used to add an authentication header to every request or to handle 401s centrally.

## RxJS in React

React knows nothing about RxJS; you open the subscription inside an effect and close it in the cleanup function:

```typescript
function useObservable<T>(source$: Observable<T>, initial: T): T {
  const [value, setValue] = useState(initial);
  useEffect(() => {
    const subscription = source$.subscribe(setValue);
    return () => subscription.unsubscribe();
  }, [source$]);                               // source$ must not be recreated on every render
  return value;
}
```

For ordinary data fetching in React, TanStack Query is enough; RxJS adds value for problems that really are streams, such as WebSocket feeds, drag and drop, or complex event combinations.

## Converting to a Promise

- **`firstValueFrom(obs$)`:** waits for the first value, then unsubscribes. If the source completes without emitting a value, it rejects with an `EmptyError` (unless the `{ defaultValue }` option is given).
- **`lastValueFrom(obs$)`:** waits for the source to **complete** and gives the last value. On a stream that never completes, such as `interval`, it never settles.
- The old **`toPromise()`** was deprecated in RxJS 7 (and will be removed in RxJS 8); it was ambiguous because it silently returned `undefined` for an empty stream.

Typical use: `const user = await firstValueFrom(this.http.get<User>('/api/users/42'));`. In the other direction, `from(promise)` turns a Promise into an Observable.

## Asked in interviews

- **"How does an Observable differ from a Promise?"** Multiple values, lazy, cancellable, operators; a Promise is single-valued and eager.
- **"What's the difference between switchMap, mergeMap, concatMap, and exhaustMap?"** Give a scenario for each: search, parallel uploads, ordered saves, double clicks.
- **"What's the difference between Subject and BehaviorSubject?"** A BehaviorSubject requires an initial value, holds the current value, and gives it to a new subscriber immediately.
- **"How do you prevent subscription leaks?"** The `async` pipe, `takeUntilDestroyed`, `takeUntil` at the end, `take(1)`.
- **"Why is the same HTTP request sent twice?"** Two subscriptions to a cold Observable (e.g. two `async` pipes in the template). The fix: a single subscription or `shareReplay({ bufferSize: 1, refCount: true })`.

## Summary

- An Observable is a lazy source that pushes multiple values over time and runs when subscribed; it's cancelled with `unsubscribe`.
- Operators are pure functions chained inside `pipe`.
- switchMap cancels, mergeMap runs in parallel, concatMap queues, exhaustMap ignores.
- combineLatest combines the latest values, forkJoin waits for all to complete. A BehaviorSubject holds the current value.
- A cold stream runs again for each subscriber; `share` or `shareReplay` is used to share it.
- An error ends the stream: put `catchError` on the inner stream. Close subscriptions with the `async` pipe or `takeUntilDestroyed`.
- You get back to a Promise with `firstValueFrom` or `lastValueFrom`; `toPromise` is the old way.
