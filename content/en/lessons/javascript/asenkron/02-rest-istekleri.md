---
title: REST Requests and fetch
summary: REST fundamentals, the pitfalls of fetch, cancellation and timeouts, error types, retries, concurrent requests and race conditions, a reusable API client, authentication, CORS, caching, and pagination.
---

Much of a front-end developer's daily work is talking to a REST API. In an interview, being able to write a `fetch` call isn't enough; what's expected is the ability to design a client layer that thinks about errors, cancellation, retries, and race conditions. For the basics of Promises and `async`/`await`, see the [Event Loop, Promises, and async/await](/tracks/javascript/event-loop-ve-promise) lesson.

## REST fundamentals

In REST everything is a **resource** and is named by a URL: `/users`, `/users/42`, `/users/42/orders`. URLs are nouns; the **HTTP method** says what to do.

| Method | Purpose | Safe | Idempotent |
| --- | --- | --- | --- |
| `GET` | Read the resource | Yes | Yes |
| `POST` | Create a new resource or start an operation | No | **No** |
| `PUT` | Replace the resource entirely | No | Yes |
| `PATCH` | Update part of the resource | No | Not guaranteed |
| `DELETE` | Delete the resource | No | Yes |

**Safe** means it doesn't change state on the server. **Idempotent** means that sending the same request once or ten times leaves the same result on the server: no matter how many times `PUT /users/42 { name: 'Ada' }` is sent, the result is the same; `POST /orders` creates a new order every time. This distinction determines which requests can be retried automatically.

Status codes:

- **2xx success:** `200 OK`, `201 Created` (the new resource's address is in the `Location` header), `204 No Content` (no body).
- **3xx redirection and caching:** `301`/`308` moved permanently, `304 Not Modified`.
- **4xx client error:** `400` bad request, `401` not authenticated ("who are you?"), `403` forbidden ("I know who you are, but you don't have permission"), `404`, `409` conflict, `422` validation error, `429` too many requests.
- **5xx server error:** `500`, `502`/`504` gateway problems, `503` service temporarily unavailable.

Common headers: `Content-Type` (the format of the body I'm sending), `Accept` (the response format I want), `Authorization`, `Cache-Control`, `ETag`, `Retry-After`.

## fetch in detail

**The most common mistake:** `fetch` rejects only on a network error or when it's aborted. A `404` or `500` response is still a response; the Promise fulfills. You have to check the status yourself with `response.ok` (in the 200–299 range).

```javascript
const response = await fetch('/api/users/42');
if (!response.ok) {
  throw new Error(`HTTP ${response.status}`);   // without this line a 404 slips through silently
}
const user = await response.json();             // the body is read through a Promise too, and only once
```

To send a JSON body you serialize it yourself and add the header: `fetch('/api/orders', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(order) })`. `fetch` doesn't serialize the object for you; if you write `body: order`, the server receives `"[object Object]"`. When sending `FormData`, **don't** add the `Content-Type` header; the browser writes it itself, together with the `boundary` value.

Instead of concatenating query parameters by hand, use `URLSearchParams`; it encodes them correctly:

```javascript
const params = new URLSearchParams({ q: 'çay & kahve', page: 2 });
params.append('tag', 'sıcak');
params.append('tag', 'yeni');                  // the same key can appear more than once
const url = new URL('/api/products', 'https://example.com');
url.search = params.toString();
console.log(url.href);
// https://example.com/api/products?q=%C3%A7ay+%26+kahve&page=2&tag=s%C4%B1cak&tag=yeni
```

## Cancellation and timeouts

`fetch` has no timeout of its own; if no response arrives, the request can wait a very long time. Cancellation is done with `AbortController`, timeouts with `AbortSignal.timeout`, and `AbortSignal.any` combines the two:

```javascript
const controller = new AbortController();
cancelButton.onclick = () => controller.abort();

try {
  const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(5000)]);
  const response = await fetch('/api/report', { signal });
  // ...
} catch (error) {
  if (error.name === 'TimeoutError') showMessage('The server did not respond.');
  else if (error.name === 'AbortError') { /* the user cancelled: not an error */ }
  else throw error;
}
```

Cancelling doesn't mean the request never reached the server: a `POST` may already have been processed; you've only stopped waiting for its response.

## Telling error types apart

| Type | What it looks like | What to do |
| --- | --- | --- |
| Network error | `fetch` rejects with a `TypeError` ("Failed to fetch"). CORS errors look the same. | Connection message, retry |
| Cancellation / timeout | `AbortError` / `TimeoutError` | Swallow cancellation silently; report the timeout |
| HTTP error | `response.ok === false`; the body often has details (`application/problem+json`) | Depends on the status: 401 session, 422 form errors, 5xx retry |
| Parse error | `response.json()` throws a `SyntaxError` (an HTML error page, an empty `204` body) | Log it; check the content type |

## Retries and exponential backoff

Retry only **transient** errors (network errors, `408`, `429`, `500`, `502`, `503`, `504`) and only **idempotent** requests. A `400` or `404` won't be fixed by trying again; blindly repeating a `POST` means a duplicate order or a duplicate payment. If a `POST` is to be retried, the server must support an `Idempotency-Key` header. The wait doubles with each attempt (**exponential backoff**), and a random amount (**jitter**) is added so that thousands of clients don't come back at the same moment.

```javascript
const RETRYABLE = new Set([408, 429, 500, 502, 503, 504]);
const IDEMPOTENT = new Set(['GET', 'HEAD', 'PUT', 'DELETE']);
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function fetchWithRetry(url, options = {}, { retries = 3, baseDelay = 500 } = {}) {
  const method = (options.method ?? 'GET').toUpperCase();
  const maxRetries = IDEMPOTENT.has(method) ? retries : 0;   // POST isn't retried

  for (let attempt = 0; ; attempt++) {
    try {
      const response = await fetch(url, options);
      if (!RETRYABLE.has(response.status) || attempt >= maxRetries) return response;
    } catch (error) {
      if (options.signal?.aborted || attempt >= maxRetries) throw error;   // stop if aborted
    }
    await wait(baseDelay * 2 ** attempt + Math.random() * baseDelay);    // ~500, 1000, 2000 ms
  }
}
```

If the server sends a `Retry-After` header with a `429` or `503`, follow it instead of your own calculation.

## Concurrent requests

Start independent requests together with `Promise.all`; if some of them may fail, use `Promise.allSettled`. But starting 500 requests at once strains both the server and the browser (over HTTP/1.1 the browser opens about 6 connections to a server at a time). The solution is **limited concurrency**:

```javascript
async function mapWithLimit(items, limit, task) {
  const results = new Array(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const index = next++;                 // single thread: two workers can't take the same index
      results[index] = await task(items[index], index);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;                           // in input order
}
// mapWithLimit(userIds, 5, (id) => api.get(`/users/${id}`)): at most 5 requests at a time
```

## Race conditions

The user types "ja" into a search box, then "java". Two requests go out; if the "ja" response arrives later, **the old response overwrites the new one**:

```javascript
const fakeFetch = (term, ms) => new Promise((resolve) => setTimeout(() => resolve(term), ms));

let shown = '';
async function search(term, ms) {
  shown = await fakeFetch(term, ms);
  console.log('on screen:', shown);
}

search('ja', 200);     // slow response
search('java', 50);    // fast response
// on screen: java
// on screen: ja      ← the user typed "java" but the "ja" results stayed on screen
```

Two solutions: accept only the response to the **latest** request (with a counter), or **cancel** the previous request when a new one starts. Cancelling also cuts unnecessary network traffic:

```javascript
let controller;
async function search(term) {
  controller?.abort();                       // the previous request no longer matters
  controller = new AbortController();
  const response = await fetch(`/api/search?q=${encodeURIComponent(term)}`, { signal: controller.signal });
  render(await response.json());            // a cancelled call rejects with AbortError: the caller should swallow it
}
```

In React, the solution to the same problem with a `useEffect` cleanup function is in the [Render Model and Hooks](/tracks/react/render-modeli-ve-hooklar) lesson; in RxJS it's a single operator: `switchMap` ([RxJS and Observables](/tracks/javascript/rxjs-ve-observable)).

## A reusable API client

Instead of scattering `fetch` calls across components, gather the base URL, the authentication header, the timeout, and error handling **in a single layer**:

```typescript
export class ApiError extends Error {
  constructor(public readonly status: number, public readonly body: unknown) {
    super(`HTTP ${status}`);
    this.name = 'ApiError';
  }
}

type RequestOptions = {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  query?: Record<string, string | number>;
  signal?: AbortSignal;
};

export function createApiClient(baseUrl: string, getToken: () => string | null) {
  async function request<T>(path: string, { method = 'GET', body, query, signal }: RequestOptions = {}): Promise<T> {
    const url = new URL(path, baseUrl);
    for (const [key, value] of Object.entries(query ?? {})) url.searchParams.set(key, String(value));

    const headers: Record<string, string> = { Accept: 'application/json' };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const token = getToken();
    if (token) headers.Authorization = `Bearer ${token}`;

    const response = await fetch(url, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: signal ?? AbortSignal.timeout(10_000),
    });

    const isJson = response.headers.get('Content-Type')?.includes('json');
    const data: unknown = isJson ? await response.json() : await response.text();
    if (!response.ok) throw new ApiError(response.status, data);   // in one place
    return data as T;
  }

  return {
    get: <T>(path: string, options?: Omit<RequestOptions, 'method' | 'body'>) => request<T>(path, options),
    post: <T>(path: string, body: unknown) => request<T>(path, { method: 'POST', body }),
    // put, patch, delete work the same way
  };
}

// const api = createApiClient(API_URL, getToken);
// const user = await api.get<User>('/users/42');   // user: User
```

`data as T` is a **statement of trust**; it validates nothing at runtime, and if the server returns a different shape, the bug surfaces much later. For real validation at the boundary, a schema library such as Zod is used (`UserSchema.parse(data)`). Refreshing the session and retrying the request once when a `401` arrives, or redirecting to the login page, is also this layer's job.

### Axios and interceptors

Axios offers the same layer out of the box: it **rejects** on non-2xx responses, parses JSON itself, has a `timeout` option, and provides **interceptors** for stepping in to modify every request or response:

```javascript
const api = axios.create({ baseURL: 'https://api.example.com', timeout: 10_000 });

api.interceptors.request.use((config) => {
  const token = sessionStorage.getItem('token');
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});
```

A response interceptor (`api.interceptors.response.use(onSuccess, onError)`) is for central concerns such as redirecting to login on a 401; its error handler must not swallow the error and should return `Promise.reject(error)`. Cancellation in Axios is also done with `signal`; the old `CancelToken` is deprecated.

## Authentication

- **Bearer token:** the client adds the `Authorization: Bearer <token>` header. Keeping the token in `localStorage` exposes it to every script on the page (XSS); keeping it in memory is safer, but it's lost when the page reloads.
- **Cookie:** the server writes an `HttpOnly; Secure; SameSite` session cookie with `Set-Cookie`; JavaScript can't read it, and the browser attaches it to every request itself. By default `fetch` sends cookies only to the same origin (`credentials: 'same-origin'`); if the API is on another origin, `credentials: 'include'` is required. Cookies bring CSRF risk; `SameSite=Lax` or `Strict`, plus a CSRF token when needed, prevents it.

## CORS and preflight

Because of the **same-origin policy**, the browser doesn't show JavaScript the response to a request a page makes to another origin (scheme + domain + port) unless the server allows it. CORS is the server granting that permission with headers such as `Access-Control-Allow-Origin`.

- If the request isn't "simple" (a method other than `GET`/`HEAD`/`POST`, a custom header such as `Authorization`, or a `Content-Type` such as `application/json`), the browser first sends a **preflight** `OPTIONS` request, and if permission doesn't come back, it never sends the actual request. `Access-Control-Max-Age` caches that response.
- For requests with cookies, the server must send `Access-Control-Allow-Credentials: true` and must name an explicit origin, not `*`.
- CORS is a rule enforced by **the browser**; `curl` and Postman don't care about it. It doesn't protect the server, and the fix is on the server, not the client. During development a proxy such as Vite's `server.proxy` setting can also be used.

## Caching

- **`Cache-Control`:** `max-age=60` (fresh for 60 seconds), `no-cache` (ask the server before using it), `no-store` (don't store it at all), `private` (only the browser may store it).
- **`ETag`:** the server identifies the version of the response with a tag. On the next request the browser sends `If-None-Match: "tag"`; if the content hasn't changed, the server returns a body-less `304 Not Modified`. The browser does this on its own through the HTTP cache; `fetch` gives you a `200` and the cached body.
- The same tag is used for optimistic concurrency on writes: `If-Match: "tag"` is added to a `PUT` request; if the resource has changed in the meantime, the server returns `412 Precondition Failed` and someone else's change isn't overwritten.

## Pagination

| Approach | Example | Pros | Cons |
| --- | --- | --- | --- |
| Offset | `?page=3&pageSize=20` | Simple; you can jump to any page | Slow at large offsets; if records are inserted, items shift or repeat |
| Cursor | `?cursor=eyJpZCI6NDJ9&limit=20` | Stable and fast; suited to infinite scrolling | You can't jump to a specific page |

A cursor-based API returns the next cursor along with the response (`{ items, nextCursor }`); when `nextCursor` comes back empty, the list has ended.

In React, TanStack Query takes over caching, deduplication, retries, and cancellation on top of this layer; see [State Management and Data Fetching](/tracks/react/durum-yonetimi-ve-veri-cekme).

## Asked in interviews

- **"Why doesn't `fetch` fall into `catch` on a 404?"** Because it rejects only on network errors and cancellation; an HTTP error is a response. `response.ok` must be checked.
- **"What's the difference between PUT and PATCH?"** PUT replaces the resource entirely and is idempotent; PATCH updates it partially, and its idempotency isn't guaranteed.
- **"I'm getting a CORS error. How would you fix it?"** Explain that the error comes from the browser, that the server has to send the permission headers, the preflight, and the `*` restriction for requests with cookies.
- **"Which requests do you retry?"** Transient errors and idempotent requests, with exponential backoff and jitter, following `Retry-After`.
- **"Old results show up in the search box."** A race condition: cancel the previous request or accept only the response to the latest one.

## Summary

- Resources are expressed with URLs, operations with methods. GET, PUT, and DELETE are idempotent; POST isn't.
- `fetch` doesn't reject on HTTP errors: always check `response.ok`.
- `AbortSignal.timeout` and `AbortController` for timeouts and cancellation; `AbortSignal.any` combines them.
- Handle network, cancellation, HTTP, and parse errors separately. Retry only transient errors and idempotent requests.
- Run many requests with limited concurrency; solve race conditions with cancellation or a "latest request wins" rule.
- Gather the base URL, authentication, timeout, and error handling in a single API client layer.
- CORS is a browser rule, and its fix is on the server. An ETag provides both caching and optimistic concurrency. Cursor pagination is stable for large lists.
