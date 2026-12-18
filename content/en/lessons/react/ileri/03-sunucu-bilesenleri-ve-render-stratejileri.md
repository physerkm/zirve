---
title: Server Components and Rendering Strategies
summary: The difference between CSR, SSR, SSG and ISR, hydration and mismatch errors, React Server Components, the 'use client' boundary, streaming with Suspense, Server Functions, and choosing the right strategy for a page.
---

React is no longer just a library that runs in the browser. With frameworks such as the Next.js App Router, some components run on the server and some in the browser. In senior frontend interviews, "What's the difference between SSR and CSR?", "Why does a hydration error happen?" and "What's the difference between a Server Component and a Client Component?" are now standard questions. In this lesson, we first look at where and when the HTML is produced, then at how React brings this down to the level of individual components.

## Four rendering strategies

The question is always the same: **where and when is the page's HTML produced?**

| Strategy | Where and when the HTML is produced | Strength | Weakness |
| --- | --- | --- | --- |
| CSR (client-side rendering) | In the browser, after the JavaScript downloads | Simple hosting, fast app-like navigation | The first screen arrives late; search engines may see an empty page |
| SSR (server-side rendering) | On the server, **on every request** | Personalized, fresh content is visible right away | Every request runs the server; slow data delays the first byte |
| SSG (static generation) | **At build time**, once | Fastest response from a CDN, cheapest hosting | Content only updates with a rebuild |
| ISR (incremental static regeneration) | At build time, then in the background at intervals | SSG speed with acceptable freshness | Stale content may be shown briefly; depends on the framework (e.g. Next.js) |

Zirve itself is a CSR application: a single-page React app built with Vite. Its content comes from the API or, in the reading version, from JSON files generated at build time.

These strategies can be mixed in one application: marketing pages as SSG, product pages as ISR, cart and account pages as SSR or CSR.

## Hydration

With SSR and SSG, the browser first receives **ready-made HTML**; the user sees the content right away, but the buttons don't work yet. Then the JavaScript arrives, and React runs the same components again in the browser to attach event handlers to the existing HTML. This is called **hydration**. Its API is `hydrateRoot`, not `createRoot`.

Hydration has a single requirement: **the first render in the browser must produce the same output as the HTML the server produced.** If it doesn't, React logs a hydration mismatch error and redraws that part from scratch in the browser, which is slow and causes flicker on screen.

Common causes of a mismatch:

- Using `Date.now()`, `new Date()` or `Math.random()` during render
- Drawing different things on the server and in the browser with a branch like `typeof window !== 'undefined'`
- The server and the browser having a different time zone or locale (`toLocaleString`)
- Invalid HTML nesting: a `<div>` inside a `<p>`, an `<a>` inside an `<a>`. The browser fixes the HTML, and the tree React expects breaks
- Browser extensions inserting elements into the page

The fix is to show a value that only the browser can know **after the first render**:

```tsx
function LocalTime() {
  const [time, setTime] = useState<string | null>(null);
  useEffect(() => setTime(new Date().toLocaleTimeString()), []);
  return <span>{time ?? '--:--'}</span>;
}
```

The server and the browser draw the same thing (`--:--`) on the first render; the real time arrives in the effect. For small, unavoidable differences (a timestamp, for example), you can give the element `suppressHydrationWarning`; it applies only to that element's own text, and it hides the error instead of fixing it.

## Server components

With SSR, component code runs both on the server and in the browser; the browser still downloads the JavaScript of **every** component on the page. **React Server Components (RSC)** change this: a server component runs **only on the server**, and its code is never sent to the browser. What reaches the browser is not the component but the result it produced.

```tsx
// A server component: it can be async and fetch data directly.
export default async function ProductPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const product = await db.products.find(id); // The database client never reaches the browser.
  return (
    <article>
      <h1>{product.name}</h1>
      <Markdown source={product.description} /> {/* Neither does the large parser library. */}
      <AddToCartButton productId={product.id} />
    </article>
  );
}
```

| | Server component | Client component |
| --- | --- | --- |
| Where it runs | Only on the server (per request or at build time) | On the server for HTML, then in the browser |
| Is its code sent to the browser | No | Yes |
| Data with `async`/`await` | Yes, directly | No; through a data-fetching library or `use` |
| `useState`, `useEffect`, event handlers | No | Yes |
| Browser APIs (`window`, `localStorage`) | No | Yes (inside an effect or an event) |
| Access to secrets (database, API keys) | Yes | Never |

In the App Router, components are **server components by default**. The places that need interactivity are marked as client components.

## The 'use client' boundary

`'use client'` at the top of a file makes that file **the entry point to the client side**: the components in the file and everything the file imports go into the browser bundle.

```tsx
'use client';

export function AddToCartButton({ productId }: { productId: string }) {
  const [adding, setAdding] = useState(false);
  return <button onClick={() => addToCart(productId, setAdding)}>Add to cart</button>;
}
```

The rules about this boundary that come up in interviews:

- **A client component is also rendered to HTML on the server.** The name "client" doesn't mean "runs only in the browser"; it means "is also sent to the browser".
- **Props crossing the boundary must be serializable**: strings, numbers, booleans, `null`/`undefined`, plain objects, arrays, `Date`, `Map`, `Set`, `BigInt`, symbols registered with `Symbol.for`, Promises and JSX. Functions (other than Server Functions) and class instances can't cross.
- **A client component can't import a server component**, but it can receive one as `children`. That way a client shell (a collapsible panel, for example) can wrap content rendered on the server.
- **Put the boundary as low in the tree as you can.** Making the whole page `'use client'` throws away all the benefits of server components; make only the small interactive part a client component.

## Streaming with Suspense

The weakness of SSR is that the page waits for its slowest data. With **streaming**, the server sends the ready part right away, and the slow parts arrive as a continuation of the same response as they become ready. `<Suspense>` draws the boundaries:

```tsx
export default function Dashboard() {
  return (
    <>
      <Header />
      <Suspense fallback={<ChartSkeleton />}>
        <SalesChart /> {/* A slow query; when it arrives, it replaces the skeleton. */}
      </Suspense>
    </>
  );
}
```

Streaming doesn't solve the **waterfall** problem by itself. Awaiting two independent pieces of data one after the other makes the total time the sum of both:

```tsx
// Bad: the second request starts only after the first one finishes.
const user = await getUser(id);
const orders = await getOrders(id);

// Good: both start together; the time is that of the slowest one.
const [user, orders] = await Promise.all([getUser(id), getOrders(id)]);
```

## Server Functions

`'use server'` at the top of a function body or of a file makes those functions **server functions that the browser can call** (formerly called Server Actions). What reaches the browser is not the function's code but a reference to it; a call becomes a network request. They're used together with forms:

```tsx
async function deletePost(formData: FormData) {
  'use server';
  const session = await auth();
  const id = String(formData.get('id'));
  const post = await db.posts.find(id);
  if (!session || post?.authorId !== session.userId) throw new Error('Unauthorized');
  await db.posts.delete(id);
  revalidatePath('/posts');
}
```

The most important rule: **every Server Function is a public API endpoint.** Being called only from a button that the author sees in the UI doesn't mean nobody else can call it directly. Validate the input and check authorization on every call, just as you would in an API controller.

## Which strategy when?

| Page | Good choice | Why |
| --- | --- | --- |
| Marketing page, blog, documentation | SSG | The content is the same for everyone and rarely changes |
| Thousands of product pages, prices change hourly | SSG + ISR (in Next.js, `export const revalidate = 3600`) | Fast and search-engine friendly; hourly freshness is enough |
| Personalized feed, cart, account page | SSR, or server components + client components | The content depends on the user |
| A highly interactive dashboard behind a login | CSR | Search engines don't care; behaving like an app matters |

To choose, ask four questions: Is the content the same for everyone? How fresh does it need to be? Do search engines matter? How interactive is the page?

## Asked in interviews

- **"What's the difference between SSR and CSR?"** Explain where the HTML is produced; mention SSR's gains for the first screen and SEO, its server cost, and hydration.
- **"Why does a hydration error happen, and how do you fix it?"** The server's and the browser's first renders differ. Time, randomness and `window` branches are taken out of the first render; invalid HTML nesting is fixed.
- **"What's the difference between a Server Component and a Client Component?"** Whether the code is sent to the browser, whether state and effects can be used, and direct access to data. `'use client'` marks a boundary; it doesn't mean "browser only".
- **"Can you pass a function from a server component to a client component?"** No; props must be serializable. Either the handler moves into the client component or a Server Function is used.
- **"How do you secure Server Actions?"** Like a public endpoint: validation and an authorization check on every call.

## Summary

- CSR, SSR, SSG and ISR differ in where and when the HTML is produced; one application can use several of them depending on the page.
- Hydration attaches event handlers to the HTML that came from the server and requires the same first render.
- The code of server components doesn't reach the browser; they can fetch data directly but can't use state or effects.
- `'use client'` is the entry point to the client side; props that cross the boundary must be serializable, and the boundary goes low in the tree.
- Streaming with Suspense separates the slow parts; independent requests are started together with `Promise.all`.
- Every Server Function is a public endpoint: validation and authorization on every call.
