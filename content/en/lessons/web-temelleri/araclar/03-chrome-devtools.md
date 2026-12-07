---
title: Debugging with Chrome DevTools
summary: The Elements, Console, Sources, Network, Performance, Lighthouse, Memory, and Application panels; breakpoint types, reading CORS errors, Core Web Vitals, finding memory leaks, device mode, the Rendering panel, React DevTools, and a systematic debugging workflow.
---

In front-end interviews, a good answer to "How do you debug a problem?" isn't "I put `console.log` everywhere". What's expected is knowing which tool to use for what, and doing it in an order. Chrome DevTools (Edge has the same tools) offers everything you need for this right inside the browser.

To open it, press `F12` or `Ctrl+Shift+I`; to open it by picking an element on the page, press `Ctrl+Shift+C`. The most useful shortcut is the **Command Menu**: with `Ctrl+Shift+P` you can find every panel and setting by name ("Show Rendering", "Disable JavaScript", "Capture full size screenshot"). The shortcuts in this lesson are for Windows/Linux; on macOS, use `Cmd` instead of `Ctrl`.

## Elements

Shows the DOM tree and the CSS applied to each element. Changes you make only affect the current page; they're lost on reload.

- **Editing the DOM:** double-click an attribute or text to change it, right-click > "Edit as HTML", drag elements to move them, hide with `H`, delete with `Delete`. `Ctrl+F` searches by text, CSS selector, or XPath.
- **Styles:** every rule that matches the element, in specificity order. A struck-through declaration has been overridden by another rule; invalid values are shown with a warning icon. Toggle declarations with the checkbox, and step values with the arrow keys. **`:hov`** forces the element into `:hover`, `:focus`, and `:active` states; indispensable for menus and tooltips. **`.cls`** adds and removes classes.
- **Computed:** the **final** values the browser computed and the **box model** diagram (margin, border, padding, content). Click the arrow next to a value to see which rule it comes from. The answer to "Why is this element 312 pixels?" is here.
- **Flexbox and Grid badges:** in the DOM tree, a badge appears next to `flex` and `grid` containers; clicking it draws the layout lines on the page. The **Layout** tab lists every grid on the page and can show line numbers and area names. The flexbox editor icon in Styles lets you try values like `justify-content` visually.
- The **Changes** tab lists the CSS changes you made in DevTools as a diff; it makes it easy to carry a fix you found by experimenting over to the code.
- The color picker shows the **contrast ratio** for text color; the **Accessibility** tab shows the element's accessible name and ARIA properties.

## Console

Shows errors and logs, but it's also a JavaScript environment that runs in the page's context.

```javascript
console.table(users, ['id', 'email']);        // an array or object as a table, with selected columns
console.group('checkout');                    // an indented, collapsible group
console.log('items', items);
console.groupEnd();
console.time('filter');                       // measuring time
const visible = rows.filter(matches);
console.timeEnd('filter');                    // filter: 12.4 ms
console.count('render');                      // how many times it was called
console.assert(total >= 0, 'negative total', total);   // only logs if the condition is false
console.trace('who called me?');              // logs the call stack
```

```javascript
$0                          // the element selected in Elements ($1–$4: the previous ones)
$('button.primary')         // document.querySelector (unless the page defines its own $)
$$('li.item')               // querySelectorAll, but returns a real array
getEventListeners($0)       // event listeners attached to the element
monitorEvents(window, 'resize')   // logs the events to the console
copy(JSON.stringify(state)) // copies the result to the clipboard
```

- **Live expression** (the eye icon in the Console toolbar, "Create live expression"): re-evaluates an expression continuously. `document.activeElement` is the classic use for focus problems.
- **Preserve log** keeps the log even when the page reloads or navigates; needed for errors that disappear during a redirect.
- The level filter (Verbose, Info, Warnings, Errors) and the text filter cut down the noise.

## Sources

The place to debug JavaScript line by line. Its advantage over `console.log`: seeing **all** variables and the call stack at that moment, without changing the code or reloading.

| Breakpoint | How | When |
| --- | --- | --- |
| Line | Click the line number | When you know where the code is |
| Conditional | Right-click the line number > "Add conditional breakpoint" | To pause in a loop only when `order.id === 42` |
| Logpoint | Right-click the line number > "Add logpoint" | To log to the console without changing the code; doesn't pause |
| DOM | Right-click the element in Elements > "Break on" > subtree modifications, attribute modifications, node removal | "Who adds this class, who removes this element?" |
| XHR/fetch | "XHR/fetch Breakpoints" in Sources, part of the URL | "Which code sends this request?" |
| Event listener | "Event Listener Breakpoints", e.g. Mouse > click | When you don't know which code handles the click |
| Exception | "Pause on uncaught exceptions" / "Pause on caught exceptions" | To catch the moment the error is thrown |
| `debugger;` | Write it in the code | Pauses there if DevTools is open; don't commit it |

Once paused:

- **Steps:** resume `F8`, step over `F10`, step into `F11`, step out `Shift+F11`.
- **Call Stack:** which calls led here; clicking a frame shows that function's variables. **Scope:** local, closure, and global variables; you can change values here. **Watch:** expressions you want to track continuously. While paused, the Console also runs in that scope.
- To skip third-party code (frameworks, `node_modules`) while stepping, right-click the file > "Add script to ignore list".

**Original code with source maps:** compiled code is unreadable. If the bundler produces source maps, Sources shows the original TypeScript and JSX files, and you set breakpoints directly in them. Without a source map, you can make a minified file readable with the `{}` button at the bottom. With **Overrides**, you can edit a local copy of a file or response that comes from the network and have it used even after reload: a quick way to try out a fix for a production bug.

## Network

Shows every request, its headers, its body, and its timing.

- **Filtering:** type buttons (Fetch/XHR, Doc, CSS, JS, Img...) and the text box: `status-code:500`, `method:POST`, `domain:api.example.com`, `larger-than:100k`; a leading `-` inverts the filter.
- **Request details:** **Headers** (request and response headers, status code), **Payload** (the sent body and query parameters), **Preview/Response**, **Initiator** (which line of code started the request), **Timing** (queueing, DNS, connection, TLS, waiting for the server response, i.e. TTFB, content download), **Cookies**.
- If the **Size** column shows `(memory cache)` or `(disk cache)`, the request never went to the network; `304` means the server was asked but the content wasn't downloaded again.
- **Disable cache:** turns off the HTTP cache while DevTools is open. **Preserve log:** keeps the list across redirects and reloads.
- **Throttling:** slow network profiles and "Offline"; the way to see loading states, timeouts, and race conditions.
- **Right-click menu:** "Copy as cURL" and "Copy as fetch" repeat the request exactly in a terminal or in the Console; for Fetch/XHR requests, "Replay XHR" sends the request again; "Block request URL" tries out what happens when a resource can't load.
- **HAR:** exports the whole session to a file; import it to inspect someone else's network problem on your own machine. A HAR can contain cookies and `Authorization` headers; clean it before sharing.

### Reading CORS errors

```text
Access to fetch at 'https://api.example.com/orders' from origin 'http://localhost:5173'
has been blocked by CORS policy: Response to preflight request doesn't pass access
control check: No 'Access-Control-Allow-Origin' header is present on the requested resource.
```

1. In Network, the request shows up with a **"CORS error"** status. For "non-simple" requests, such as those with an `Authorization` header, `Content-Type: application/json`, or `PUT`/`DELETE`, a **preflight** (`OPTIONS`) request goes first and shows up as a separate row in the list.
2. Look at the preflight response's headers: does `Access-Control-Allow-Origin` contain the right origin, do `-Allow-Methods` and `-Allow-Headers` cover what's in your request, and if you're sending cookies, is `-Allow-Credentials: true` present and the origin not `*`?
3. **The browser enforces CORS, the server fixes it.** `mode: 'no-cors'` on the client isn't a fix: it gives you an opaque response you can't read. In development, a proxy (like `/api` in this project's Vite configuration) removes the problem by sending the request from the same origin.
4. If the server returns a 500 and skips adding the CORS headers, the browser shows that as a CORS error too. Also, a request that doesn't need a preflight **has run** on the server; the browser just doesn't hand the response to JavaScript. Check the server logs as well.

## Performance

You record an interaction with **Record** and a page load with **Record and reload**. When the panel opens, it shows the page's local LCP, CLS, and INP values live. **CPU throttling** in the settings (e.g. a 4x slowdown) imitates an average phone on a powerful developer machine.

- The **Main** track is the main thread's flame chart: a task at the top, what it calls beneath it. **Long tasks** over 50 ms are marked with a red triangle and red striping in the corner; they're the main cause of slow responses to clicks (poor INP).
- The **Summary**, **Bottom-Up**, and **Call Tree** tabs at the bottom total up which functions the time was spent in.
- A "Forced reflow" warning on purple **Layout** events means **layout thrashing**: writing a style and reading a size right after forces the browser to recalculate layout synchronously.

```javascript
// Bad: write, then read, on every iteration; each read forces a layout recalculation
for (const box of boxes) {
  box.style.width = container.offsetWidth / 2 + 'px';
}

// Good: all reads first, then all writes
const half = container.offsetWidth / 2;
for (const box of boxes) {
  box.style.width = half + 'px';
}
```

## Lighthouse and Core Web Vitals

**Lighthouse** audits the page and gives Performance, Accessibility, Best Practices, and SEO scores along with concrete recommendations. What it produces is **lab data**: a single machine, simulated network and CPU. The experience of real users (**field data**) is measured with the Chrome UX Report, PageSpeed Insights, or the `web-vitals` library. The two can give different results; Google's ranking is based on field data.

| Metric | What it measures | Good | Poor |
| --- | --- | --- | --- |
| **LCP** (Largest Contentful Paint) | When the largest content element (usually the main image or heading) is painted | ≤ 2.5 s | > 4 s |
| **INP** (Interaction to Next Paint) | The time from an interaction to the next paint; one of the slowest over the page's lifetime | ≤ 200 ms | > 500 ms |
| **CLS** (Cumulative Layout Shift) | The sum of unexpected layout shifts | ≤ 0.1 | > 0.25 |

The thresholds should be met for 75% of users (the 75th percentile). INP replaced FID in March 2024. Lighthouse's page load audit involves no interaction, so it can't measure INP; it looks at **TBT** (Total Blocking Time) instead. Typical fixes: for LCP, don't make the main image `loading="lazy"`, and give it `fetchpriority="high"`; for INP, split long tasks and ship less JavaScript; for CLS, give images `width`/`height` and reserve space for late-loading content.

## Memory

If the page slows down over time and the tab's memory keeps growing, there's a leak. First, use "Show Performance monitor" from the Command Menu to watch the JS heap size and the DOM node count live. If they keep rising:

1. Take a **Heap snapshot** in the **Memory** panel.
2. Repeat the suspicious action a few times (open and close the modal, navigate back and forth between pages).
3. Take a second snapshot and switch the view to **Comparison**: which objects increased?
4. Type `Detached` into the class filter: **detached DOM** nodes, removed from the DOM but still referenced from JavaScript, are listed.
5. Select an object and follow who holds it in the **Retainers** section: usually an event listener that was never removed, an uncleared `setInterval`, a global cache, or a `useEffect` without a cleanup function.

The allocation recording on a timeline (allocations on timeline) in the Memory panel shows where memory was allocated over time; it helps find which action the leak starts with.

## Application

Inspects and changes browser-side storage:

- **Local storage**, **Session storage**, **IndexedDB:** view, edit, and delete keys and values.
- **Cookies:** each cookie's `Domain`, `Path`, `Expires`, `HttpOnly`, `Secure`, and `SameSite` values. `HttpOnly` cookies can't be read from JavaScript (`document.cookie`), but they're visible here. The answer to "Why isn't the session cookie being sent?" is often `SameSite` or `Secure`.
- **Service workers:** the registered worker and its status; "Update on reload", "Bypass for network", "Unregister". The classic cause of "I shipped a new version, but users still see the old one" is an old service worker.
- **Cache storage:** responses stored with the Cache API. "Clear site data" in the **Storage** section clears everything at once.

## Device mode and the Rendering panel

The **Device toolbar** (`Ctrl+Shift+M`) shows the page with the viewport, pixel density (DPR), and touch events of a chosen device. In "Responsive" mode, you find breakpoints by dragging the width; "Show media queries" in the toolbar menu shows the defined media queries as bars. Its limit: the engine is still desktop Chrome. Safari-specific bugs and real touch behavior need testing on a real device.

The **Rendering** panel (Command Menu > "Show Rendering"):

- **Paint flashing:** flashes repainted areas green; it immediately shows an element that's needlessly repainted all the time.
- **Layout Shift Regions:** highlights areas that shift; for finding the source of CLS.
- **Emulate CSS media type** (`print`), and emulating `prefers-color-scheme` and `prefers-reduced-motion`; for testing dark theme and reduced motion support. Emulating types of color blindness is here too.

## React DevTools

The browser extension adds two tabs to DevTools. **Components** shows the component tree and the selected component's props, state, and hook values, and lets you edit them; the selected component is available in the Console as `$r`. The "Highlight updates when components render" setting makes unnecessary renders visible. **Profiler** records an interaction and shows, in a flame graph, how long each component took to render in every commit; with the "Record why each component rendered while profiling" setting on, it also tells you why (props changed, state changed, parent rendered).

## A systematic debugging workflow

The bug: "Sometimes nothing happens when I press the save order button."

1. **Reproduce and observe.** Console open, Preserve log checked. Is there a red error? Follow the stack trace to the original line through the source map.
2. **Does the request go out?** The Fetch/XHR filter in Network. If there's no request, the problem is on the client; if there is one, look at the status code, Payload, and Response.
3. **If there's no request:** select the button in Elements and find the handler through the **Event Listeners** tab, or with "Event Listener Breakpoints > Mouse > click". Set a breakpoint, step through, read the values in Scope. If it's "sometimes", use a conditional breakpoint or a logpoint.
4. **If the request returns 4xx/5xx:** repeat it with "Copy as cURL", check the data and headers that were sent, and look at the server logs for the same timestamp.
5. **For "sometimes", change the conditions:** network throttling and CPU slowdown expose race conditions (e.g. the user clicks a second time before loading finishes).
6. **Confirm the hypothesis, fix it, prove it.** Write a test that reproduces the bug; after the fix, try again with the same steps.

The main idea: instead of changing code on a guess, **narrow down where the problem is by observing**: client or server, which event, which line, which value.

## Asked in interviews

- **"Why isn't a style applied to an element working?"** In Elements > Styles: is the rule there, is it struck through (specificity or order), is it invalid; in Computed: what's the final value and where does it come from.
- **"How do you see a variable's value without touching the code?"** A logpoint, or a breakpoint plus Scope/Watch.
- **"You're getting a CORS error. What do you do?"** I inspect the preflight and the response headers in Network; the fix is made on the server, and in development a proxy is used.
- **"The page slows down over time."** I watch memory and DOM nodes with the Performance monitor, compare heap snapshots, and inspect detached nodes and retainers.
- **"What are the Core Web Vitals?"** LCP (loading, ≤ 2.5 s), INP (interactivity, ≤ 200 ms), CLS (visual stability, ≤ 0.1); at the 75th percentile, with field data.
- **"A click responds slowly."** I look for long tasks and forced reflow warnings in a Performance recording; I split the work or move it off the main thread.

## Summary

- Elements: edit the DOM and CSS live, see the final value with Computed and the box model, force states with `:hov`.
- The Console is a JavaScript environment: `console.table`, `time`, `$0`, live expressions.
- Sources: line, conditional, logpoint, DOM, fetch, and event breakpoints; Call Stack, Scope, Watch; original code with source maps.
- Network: filter, read the details, throttle, copy as cURL; the browser enforces CORS, the server fixes it.
- Performance and Lighthouse show long tasks and LCP, INP, CLS; Memory shows leaks; Application shows storage.
- Narrow down by observing, not guessing: client or server, which event, which line, which value.
