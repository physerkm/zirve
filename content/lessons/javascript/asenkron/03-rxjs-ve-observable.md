---
title: RxJS ve Observable
summary: Observable'ın Promise'ten farkı, operatörler, switchMap, mergeMap, concatMap ve exhaustMap'in hangi durumda seçileceği, birleştirme operatörleri, Subject türleri, soğuk ve sıcak akışlar, abonelik sızıntıları, hata yönetimi, arama kutusu örneği ve Angular ile React'te kullanım.
minutes: 22
level: intermediate
---

RxJS, zaman içinde gelen değerleri (tıklamalar, tuş vuruşları, WebSocket mesajları, HTTP yanıtları) **akış** olarak ele alıp operatörlerle birleştirmeyi sağlayan bir kütüphanedir. Angular'ın HTTP, form ve yönlendirme API'leri Observable döndürdüğü için Angular ilanlarında RxJS neredeyse her zaman sorulur. Örnekler RxJS 7 API'siyle yazılmıştır; operatörler doğrudan `'rxjs'` paketinden içe aktarılır.

## Observable nedir?

Observable, **zaman içinde sıfır, bir ya da çok sayıda değer** üretebilen ve ancak **abone olunduğunda** çalışmaya başlayan bir değer kaynağıdır.

| | Tek değer | Çok değer |
| --- | --- | --- |
| Çeken (pull): tüketici ister | Fonksiyon | Iterator |
| İten (push): üretici gönderir | Promise | **Observable** |

Özünde Observable, "abone olunca çalışan ve temizleme yolu döndüren bir fonksiyon"dur. Kütüphanesiz bir taslak, Promise ile farkı gösterir:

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
  console.log('Promise çalıştı');            // Promise oluşturulur oluşturulmaz çalışır
  resolve(42);
});

const ticks$ = interval$(100);               // henüz hiçbir şey olmaz
console.log('abone olmadan önce');

const subscription = ticks$.subscribe({ next: (value) => console.log('tick', value) });
setTimeout(() => subscription.unsubscribe(), 350);
// Promise çalıştı
// abone olmadan önce
// tick 0
// tick 1
// tick 2
```

| | Promise | Observable |
| --- | --- | --- |
| Değer sayısı | Tam olarak bir | Sıfır, bir ya da sonsuz |
| Başlama | **Eager**: oluşturulunca çalışır | **Lazy**: abone olununca çalışır |
| Paylaşım | Bütün `then`'ler aynı sonucu alır | Varsayılan olarak her abone kendi çalıştırmasını alır |
| İptal | Yok (`fetch` için ayrıca `AbortController`) | `unsubscribe()` |
| Zamanlama | Geri çağrılar her zaman eşzamansız | Eşzamanlı da yayabilir |
| Dönüştürme | `then` | Zengin operatör kütüphanesi |

## Observable, Observer, Subscription

```typescript
import { Observable } from 'rxjs';

const numbers$ = new Observable<number>((subscriber) => {
  subscriber.next(1);
  subscriber.next(2);
  subscriber.complete();
  subscriber.next(3);                          // complete'ten sonra yok sayılır
  return () => console.log('temizlendi');      // abonelik bitince çalışır
});

const subscription = numbers$.subscribe({      // Observer: next, error, complete
  next: (value) => console.log('değer', value),
  error: (err) => console.error(err),
  complete: () => console.log('tamamlandı'),
});
// değer 1, değer 2, tamamlandı, temizlendi
```

Sözleşme: sıfır ya da daha fazla `next`, ardından **en fazla bir** `error` ya da `complete`. Bunlardan biri geldikten sonra akış biter. **Subscription**, çalışan aboneliği temsil eder; `unsubscribe()` üreticiyi durdurur ve temizleme fonksiyonunu çağırır. Adın sonundaki `$` bir Observable olduğunu belirten yaygın bir adlandırma geleneğidir.

## Oluşturma operatörleri

```typescript
import { of, from, fromEvent, interval, timer } from 'rxjs';

of(1, 2, 3);                          // verilen değerleri eşzamanlı yayar ve tamamlanır
from([1, 2, 3]);                      // dizi, iterable ya da Promise'ten
from(fetch('/api/users'));            // Promise → tek değerli Observable (fetch hemen başlar; lazy için defer)
fromEvent(button, 'click');           // DOM olayları; asla tamamlanmaz
interval(1000);                       // 0, 1, 2, ... her saniye; asla tamamlanmaz
timer(500);                           // 500 ms sonra 0 yayar ve tamamlanır
timer(0, 1000);                       // hemen başlar, sonra her saniye
```

## pipe ve operatörler

Operatörler, bir Observable alıp yeni bir Observable döndüren saf fonksiyonlardır. `pipe` onları sırayla bağlar; kaynak değişmez.

```typescript
import { interval, map, filter, tap, scan, take } from 'rxjs';

interval(100).pipe(
  map((n) => n + 1),
  filter((n) => n % 2 === 0),
  tap((n) => console.log('çift:', n)),   // yan etki için; değeri değiştirmez
  scan((sum, n) => sum + n, 0),           // reduce gibi, ama her adımda ara sonucu yayar
  take(3),                                // 3 değerden sonra tamamlanır ve kaynaktan çıkar
).subscribe({ next: (total) => console.log('toplam:', total), complete: () => console.log('bitti') });
// çift: 2, toplam: 2, çift: 4, toplam: 6, çift: 6, toplam: 12, bitti
```

Aşağıdaki bölümlerde sık kullanılan diğerleri: `debounceTime(300)` değerler 300 ms durulunca son değeri yayar; `distinctUntilChanged()` bir öncekiyle aynı değeri geçirmez; `takeUntil(notifier$)` bildirici yayınca tamamlanır; `catchError` hatayı yakalayıp yerine bir Observable koyar; `retry` hata gelince kaynağa yeniden abone olur.

## Yüksek mertebeden eşleme: switchMap, mergeMap, concatMap, exhaustMap

Her değer için bir istek atmak istediğinizde `map` bir Observable'lar akışı (`Observable<Observable<T>>`) üretir. Eşleme operatörleri iç Observable'lara abone olup sonuçlarını tek akışta toplar. Fark, **önceki iç akış bitmeden yeni değer geldiğinde** ne yaptıklarındadır.

```typescript
import { of, timer, map, switchMap, mergeMap, concatMap, exhaustMap } from 'rxjs';

const request = (id: number) => timer(100).pipe(map(() => `yanıt ${id}`));   // 100 ms süren istek

of(1, 2, 3).pipe(switchMap(request));    // yanıt 3                           (öncekiler iptal)
of(1, 2, 3).pipe(mergeMap(request));     // yanıt 1, yanıt 2, yanıt 3 (~100 ms, paralel)
of(1, 2, 3).pipe(concatMap(request));    // yanıt 1, 2, 3 (100, 200, 300 ms'de; sırayla)
of(1, 2, 3).pipe(exhaustMap(request));   // yanıt 1                           (yeniler yok sayıldı)
```

| Operatör | Yeni değer gelince | Tipik kullanım |
| --- | --- | --- |
| `switchMap` | Öncekini **iptal eder**, yeniye geçer | Arama kutusu, rota parametresiyle veri yükleme: yalnızca son sonuç önemli |
| `mergeMap` | Hepsini **paralel** çalıştırır; sıra garanti değil | Bağımsız işler (birden fazla dosya yükleme); `mergeMap(fn, 3)` ile eşzamanlılık sınırı |
| `concatMap` | **Kuyruğa** alır, sırayla çalıştırır | Sıranın önemli olduğu kayıtlar (otomatik kaydetme) |
| `exhaustMap` | Mevcut bitene kadar yenileri **yok sayar** | Giriş ya da ödeme düğmesine çift tıklama |

Dikkat: yazma isteklerinde `switchMap` tehlikelidir; iptal edilen bir `POST` sunucuda işlenmiş olabilir ve yanıtı kaybolur.

## Birleştirme operatörleri

| Operatör | Ne zaman yayar | Örnek |
| --- | --- | --- |
| `combineLatest([a$, b$])` | Her kaynak en az bir kez yaydıktan sonra, **herhangi biri** değişince hepsinin son değerini | Filtre + sıralama + sayfa → liste isteği |
| `forkJoin([a$, b$])` | **Hepsi tamamlanınca**, her birinin son değerini bir kez | `Promise.all` karşılığı: sayfa için paralel istekler |
| `merge(a$, b$)` | Herhangi bir kaynak yayınca, o değeri | Farklı kaynaklardan gelen olayları tek akışta toplamak |
| `zip(a$, b$)` | Her kaynaktan birer değer gelince, sırayla eşleyerek | İki akışın n'inci değerlerini eşleştirmek |

`forkJoin` içine hiç tamamlanmayan bir akış (`interval`, `fromEvent`) koyarsanız asla yaymaz; değer yaymadan tamamlanan bir kaynak varsa da hiç yaymadan tamamlanır. `combineLatest` ve `forkJoin` dizi yerine nesne de alır: `forkJoin({ user: user$, orders: orders$ })`.

## Subject türleri

Subject hem Observable hem Observer'dır: `next()` ile değer itilir ve bütün abonelere **aynı** değer gider (multicast).

| Tür | Yeni aboneye ne verir | Kullanım |
| --- | --- | --- |
| `Subject` | Hiçbir şey; yalnızca abone olduktan sonraki değerler | Olay yolu |
| `BehaviorSubject(initial)` | **Güncel değeri** hemen; başlangıç değeri zorunlu, `.value` ile okunur | Durum: oturumdaki kullanıcı, sepet |
| `ReplaySubject(n)` | Son `n` değeri | Geç gelenlerin geçmişi görmesi |
| `AsyncSubject` | Yalnızca tamamlanınca son değeri | Nadiren; tek sonuçlu hesap |

```typescript
const count$ = new BehaviorSubject(0);
count$.subscribe((v) => console.log('A', v));
count$.next(1);
count$.subscribe((v) => console.log('B', v));   // hemen güncel değeri alır
count$.next(2);
// A 0, A 1, B 1, A 2, B 2
```

Bir serviste Subject'i özel tutup dışarıya `asObservable()` ile salt okunur bir akış verin; böylece durumu yalnızca servis değiştirebilir.

## Soğuk ve sıcak Observable

- **Soğuk:** üretici her abonelikte **yeniden** oluşturulur. `HttpClient.get`, `interval`, `of` soğuktur. Aynı HTTP Observable'ına iki kez abone olmak **iki istek** demektir.
- **Sıcak:** üretici aboneliklerden bağımsız yaşar ve değerleri paylaşır. Subject'ler sıcaktır.

Soğuk bir kaynağı paylaşmak için `share()` (bütün abonelere tek çalıştırma) ya da `shareReplay({ bufferSize: 1, refCount: true })` (geç gelenlere son değeri de verir) kullanılır. `refCount: true` olmadan `shareReplay`, bütün aboneler ayrılsa bile kaynağa abone kalır; sonsuz bir kaynakta bu bir sızıntıdır.

## Abonelik sızıntıları

`interval`, `fromEvent` ve Subject'ler kendiliğinden tamamlanmaz. Bileşen yok edilir ama abonelik yaşamaya devam ederse geri çağrı çalışmayı sürdürür, bellek serbest bırakılmaz ve bileşen her açıldığında bir abonelik daha eklenir. Önleme yolları:

- **Angular'da `async` pipe:** aboneliği şablon açar ve kapatır; en temiz yol.
- **`takeUntilDestroyed()`** (Angular 16+, `@angular/core/rxjs-interop`) ya da klasik `takeUntil(this.destroy$)`. `takeUntil` zincirin **en sonunda** olmalıdır; ondan sonra gelen bir `switchMap` iç aboneliği açık bırakabilir.
- Tek değer gerekiyorsa `take(1)` ya da `first()`.
- Elle abonelikte `subscription.unsubscribe()` (React'te effect temizleme fonksiyonunda).

Örneğin bir Angular bileşeninin yapıcısında: `interval(1000).pipe(switchMap(() => this.http.get<number>('/api/price')), takeUntilDestroyed()).subscribe(...)`. Bileşen yok edildiğinde akış tamamlanır ve devam eden istek de iptal edilir.

## Hata yönetimi

Bir hata akışı **sonlandırır**: `error` geldikten sonra o abonelik bir daha değer yaymaz. `catchError` hatayı yakalayıp yerine bir Observable koyar; `retry` kaynağa yeniden abone olur:

```typescript
http.get<Product[]>('/api/products').pipe(
  retry({ count: 3, delay: (_error, attempt) => timer(2 ** attempt * 500) }),   // üstel geri çekilme
  catchError((error) => {
    console.error(error);
    return of([]);                             // yedek değer; ya da throwError(() => error)
  }),
);
```

Uzun ömürlü bir akışta (arama kutusu) `catchError`'ı **iç** Observable'a koyun. Dış akışa konursa ilk hatada bütün akış tamamlanır ve arama kutusu bir daha çalışmaz. Eski `retryWhen` kullanımdan kaldırılmıştır; yerine `retry({ delay })` kullanılır.

## Klasik örnek: arama kutusu

[REST İstekleri ve fetch](/tracks/javascript/rest-istekleri) dersinde elle çözdüğümüz yarış durumu, RxJS'te birkaç operatördür:

```typescript
import { fromEvent, map, debounceTime, distinctUntilChanged, filter, switchMap, catchError, of } from 'rxjs';
import { ajax } from 'rxjs/ajax';

const input = document.querySelector<HTMLInputElement>('#search')!;

const results$ = fromEvent(input, 'input').pipe(
  map(() => input.value.trim()),
  debounceTime(300),                         // her tuşta değil, yazmaya ara verince
  distinctUntilChanged(),                    // "java" → "javas" → "java": aynı terimi tekrar arama
  filter((term) => term.length >= 2),
  switchMap((term) =>                        // yeni terim gelince önceki isteği iptal et
    ajax.getJSON<string[]>(`/api/search?q=${encodeURIComponent(term)}`).pipe(
      catchError(() => of([])),              // hata yalnızca bu isteği etkilesin
    ),
  ),
);

results$.subscribe((items) => render(items));
```

`switchMap` önceki iç Observable'dan çıktığında `ajax` isteği gerçekten iptal edilir; eski yanıt asla ekrana ulaşamaz.

## Angular'da RxJS

`HttpClient` soğuk bir Observable döndürür: abone olunmadan istek gitmez, yanıt gelince tamamlanır ve aboneliği bırakmak isteği iptal eder. Şablonda `async` pipe aboneliği yönetir:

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

Modern Angular'da bileşen durumu için **signal**'ler öne çıktı; RxJS olaylar, HTTP ve zaman içindeki akışlar için kalır. `toSignal(obs$)` ve `toObservable(signal)` ikisi arasında köprü kurar. HTTP interceptor'ları da Observable üzerinde çalışır; her isteğe kimlik doğrulama başlığı eklemek ya da 401'i merkezi olarak ele almak için kullanılır.

## React'te RxJS

React RxJS'i bilmez; aboneliği bir effect içinde açıp temizleme fonksiyonunda kapatırsınız:

```typescript
function useObservable<T>(source$: Observable<T>, initial: T): T {
  const [value, setValue] = useState(initial);
  useEffect(() => {
    const subscription = source$.subscribe(setValue);
    return () => subscription.unsubscribe();
  }, [source$]);                               // source$ her render'da yeniden oluşturulmamalı
  return value;
}
```

Sıradan veri çekme için React'te TanStack Query yeterlidir; RxJS, WebSocket akışları, sürükle-bırak ya da karmaşık olay birleştirme gibi gerçekten akış olan sorunlarda değer katar.

## Promise'e dönüşüm

- **`firstValueFrom(obs$)`:** ilk değeri bekler, sonra abonelikten çıkar. Kaynak değer yaymadan tamamlanırsa `EmptyError` ile reddeder (`{ defaultValue }` seçeneği verilmediyse).
- **`lastValueFrom(obs$)`:** kaynağın **tamamlanmasını** bekler ve son değeri verir. `interval` gibi hiç tamamlanmayan bir akışta asla sonuçlanmaz.
- Eski **`toPromise()`** RxJS 7'de kullanımdan kaldırıldı (RxJS 8'de silinecek); boş akışta sessizce `undefined` döndürdüğü için belirsizdi.

Tipik kullanım: `const user = await firstValueFrom(this.http.get<User>('/api/users/42'));`. Ters yönde `from(promise)` bir Promise'i Observable'a çevirir.

## Mülakatta sorulur

- **"Observable ile Promise farkı?"** Çok değer, lazy, iptal edilebilir, operatörler; Promise tek değerli ve eager.
- **"switchMap, mergeMap, concatMap, exhaustMap farkı?"** Her biri için bir senaryo verin: arama, paralel yükleme, sıralı kayıt, çift tıklama.
- **"Subject ile BehaviorSubject farkı?"** BehaviorSubject bir başlangıç değeri ister, güncel değeri tutar ve yeni aboneye hemen verir.
- **"Abonelik sızıntısını nasıl önlersiniz?"** `async` pipe, `takeUntilDestroyed`, en sonda `takeUntil`, `take(1)`.
- **"Aynı HTTP isteği neden iki kez gidiyor?"** Soğuk Observable'a iki abonelik (ör. şablonda iki `async` pipe). Çözüm: tek abonelik ya da `shareReplay({ bufferSize: 1, refCount: true })`.

## Özet

- Observable, zaman içinde çok değer iten ve abone olunca çalışan lazy bir kaynaktır; `unsubscribe` ile iptal edilir.
- Operatörler `pipe` içinde zincirlenen saf fonksiyonlardır.
- switchMap iptal eder, mergeMap paralel çalıştırır, concatMap sıraya koyar, exhaustMap yok sayar.
- combineLatest son değerleri birleştirir, forkJoin hepsinin tamamlanmasını bekler. BehaviorSubject güncel değeri tutar.
- Soğuk akış her abonede yeniden çalışır; paylaşmak için `share` ya da `shareReplay` kullanılır.
- Hata akışı bitirir: `catchError`'ı iç akışa koyun. Abonelikleri `async` pipe ya da `takeUntilDestroyed` ile kapatın.
- Promise'e `firstValueFrom` ya da `lastValueFrom` ile dönülür; `toPromise` eskidir.
