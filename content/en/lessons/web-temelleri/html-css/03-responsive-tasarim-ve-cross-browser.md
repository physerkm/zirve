---
title: Responsive Design and Cross-Browser Compatibility
summary: The mobile-first approach, media queries and content-driven breakpoints, fluid typography with clamp, container queries, touch and high-DPI devices, safe areas, feature detection, Autoprefixer and Browserslist, polyfills vs. transpiling, testing methods, and typical differences in Safari.
---

Responsive design means a single codebase works properly at every size, from a phone to a wide screen. Cross-browser compatibility means the same code behaves the same way across different browser engines. Job listings mention them together, as "responsive, cross-browser, and cross-device compatible interfaces", because both ask the same question: "You can't choose the user's device or browser; does your page still work?"

## The building blocks

Responsive design rests on three ideas: **fluid layouts** (proportions instead of fixed widths), **flexible media** (images don't overflow their container), and **media queries**. The prerequisite for all of them is the viewport meta tag:

```html
<meta name="viewport" content="width=device-width, initial-scale=1">
```

Without this line, mobile browsers render the page as a desktop page roughly 980px wide and shrink it to fit the screen; the media queries you wrote for narrow screens don't kick in either. `width=device-width` sets the viewport to the device's width in CSS pixels. **Don't disable** zoom with `user-scalable=no` or `maximum-scale=1`; it's an accessibility problem for users with low vision.

```css
img, video { max-width: 100%; height: auto; }   /* media never overflows its container */
```

## Mobile-first and media queries

Write the base styles for the smallest screen first, then add layers for wider screens with `min-width` media queries:

```css
/* Base: a single column, valid on every screen */
.products {
  display: grid;
  gap: 1rem;
}

@media (min-width: 40em) {          /* roughly 640px and up */
  .products { grid-template-columns: repeat(2, 1fr); }
}

@media (min-width: 64em) {          /* roughly 1024px and up */
  .products { grid-template-columns: repeat(4, 1fr); }
}
```

Why mobile-first:

- The mobile device is the most constrained: a small screen, a weak processor, an unreliable network. Building the base for it avoids writing styles that have to be undone on large screens.
- It forces content prioritization: on a narrow screen you decide what's truly necessary.
- `min-width` queries stack on top of each other; working down from desktop with `max-width` often means fighting to reset things.

**Breakpoints are chosen by content**, not by a list of devices: narrow the window and add a breakpoint where the layout breaks (a line gets too long, cards get squeezed). The ready-made values of Bootstrap (576, 768, 992, 1200, 1400px) or Tailwind (640, 768, 1024, 1280, 1536px) are good starting points, not rules. Writing breakpoints in `em` makes the layout follow along when the user increases the browser's default text size.

The Media Queries Level 4 range syntax (`@media (width >= 40em)`) is supported in modern browsers; if you target older browsers, `min-width` is safer. Commonly used features besides width:

```css
@media (prefers-color-scheme: dark) {
  :root { --bg: #111; --text: #eee; }
}
@media (orientation: landscape) and (max-height: 30em) {
  .hero { min-height: auto; }        /* no giant header area on a phone turned sideways */
}
@media print {
  nav, .ads { display: none; }
}
```

## Fluid typography and sizing

```css
h1 {
  font-size: clamp(1.75rem, 1.2rem + 2.5vw, 3rem);   /* minimum, preferred, maximum */
}
.container {
  width: min(100% - 2rem, 70rem);   /* 1rem of space at the edges on narrow screens, at most 70rem on wide ones */
  margin-inline: auto;
}
```

`clamp(MIN, PREFERRED, MAX)` keeps a value between two bounds; the expression in the middle, which contains `vw`, grows with the screen, so a single line replaces several media queries. Add a `rem` part to the preferred value: if you use only `vw`, the text doesn't grow when the user zooms, which can conflict with WCAG's resize-text criterion.

A grid that is responsive on its own, without media queries:

```css
.cards {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 16rem), 1fr));
  gap: 1rem;
}
```

`min(100%, 16rem)` prevents a card from overflowing its container even on the narrowest screen.

## Responsive images

The tools we saw in the first lesson come together here:

- **`srcset` + `sizes`:** different widths of the same image; the browser chooses based on screen size and pixel density, so a phone doesn't download the 2000px file.
- **`<picture>` + `media`:** a differently cropped image on narrow screens (art direction).
- **`<picture>` + `type`:** a newer format for browsers that support AVIF or WebP, JPEG for the rest.
- Locking the box's proportions with **`aspect-ratio` and `object-fit`**:

```css
.thumbnail {
  width: 100%;
  aspect-ratio: 4 / 3;
  object-fit: cover;        /* fills by cropping, without distorting the ratio */
}
```

## Container queries

A media query looks at the viewport. Yet the same card component may be used both in a wide main content area and in a narrow sidebar. A container query styles a component based on the size of **its own container**:

```css
.card-list {
  container-type: inline-size;     /* this element's width can be queried */
  container-name: cards;
}

.card { display: grid; gap: 0.5rem; }

@container cards (min-width: 28rem) {
  .card { grid-template-columns: 8rem 1fr; }   /* image on the left if there's enough room */
}
```

Container queries are supported in all current major browsers; if you need to support very old versions, check caniuse. They also provide container-relative units such as `cqi` (1% of the container's width). The rule: **media queries for page layout, container queries for reusable components.**

## Touch and pointer

Screen width doesn't tell you the input method: there are laptops with touchscreens and tablets with a keyboard and mouse attached. Query **input capabilities** instead:

| Media feature | Meaning |
| --- | --- |
| `(hover: hover)` | The primary input device supports hovering: mouse, touchpad |
| `(hover: none)` | It doesn't: touchscreen |
| `(pointer: fine)` | A precise pointer: mouse |
| `(pointer: coarse)` | A coarse pointer: finger |
| `any-hover`, `any-pointer` | **Any** connected input device, not just the primary one |

```css
/* Apply the hover effect only on devices that truly hover;
   on touch it shouldn't stay "stuck" after a tap */
@media (hover: hover) {
  .card:hover { box-shadow: 0 4px 12px rgb(0 0 0 / 0.15); }
}

@media (pointer: coarse) {
  .toolbar button { min-width: 44px; min-height: 44px; }
}
```

Don't tie important information or functionality to hover alone (such as a menu that opens only on hover); it becomes unreachable on touch devices and with the keyboard.

## Cross-device details

- **Touch targets:** a finger is much thicker than a mouse pointer. Apple recommends about 44×44pt, Material Design 48×48dp; WCAG 2.2 AA requires at least 24×24 CSS pixels (or enough spacing). Enlarge the clickable area of small icon buttons with padding.
- **High-DPI screens:** `window.devicePixelRatio` can be 2 or 3; a 1x image looks blurry. Use `srcset` for photos and resolution-independent **SVG** for icons and logos. If needed, `@media (min-resolution: 2dppx)`.
- **Safe areas:** on screens with notches and rounded corners, if content is to extend to the edges, `viewport-fit=cover` is added to the viewport tag and the edge spacing is adjusted with `env()`:

```html
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
```

```css
.bottom-bar {
  position: fixed;
  bottom: 0;
  padding-bottom: max(1rem, env(safe-area-inset-bottom));   /* don't end up under the system bar at the bottom edge of the screen */
}
```

- **The dynamic viewport:** the visible height changes as the address bar shows and hides; for full-screen sections use `100dvh` or `100svh` instead of `100vh`.
- **Network and CPU:** on mobile, large JavaScript bundles and images are the biggest cost. Being responsive isn't only about layout; it's also about the size of the resources you load.

## Cross-browser: engines and support

| Engine | Browsers |
| --- | --- |
| **Blink** | Chrome, Edge, Opera, Samsung Internet, and other Chromium-based browsers |
| **WebKit** | Safari (macOS and iOS) |
| **Gecko** | Firefox |

On iOS, Apple's rules long required Chrome and Firefox to use the WebKit engine as well (this rule has been relaxed in some regions). The practical consequence: **Chrome on an iPhone often behaves like Safari**; testing in desktop Chrome doesn't cover iOS.

Check support before using a feature:

- **caniuse.com:** support tables by browser version and global usage shares.
- The compatibility tables on **MDN** and the **Baseline** label: they summarize at a glance whether a feature is usable across all major browsers.
- Decide which browsers to support based on your product's **analytics data**; this list is called a support matrix.

### Progressive enhancement vs. graceful degradation

- **Progressive enhancement:** start from a solid base that works for everyone (semantic HTML, basic CSS) and add richness layer by layer for capable browsers. Example: the form submits even without JavaScript; if JavaScript is available, instant validation and submission without a page reload are added.
- **Graceful degradation:** build the full-featured experience for modern browsers and make sure it degrades acceptably in older ones.

The result can look similar, but the direction is different. Progressive enhancement is generally preferred because it removes the risk of losing core functionality from the start. CSS suits this approach: the browser **ignores an unknown property or value without raising an error**, so you can write the fallback first and the modern value after it:

```css
.hero {
  height: 100vh;      /* fallback: browsers that don't know dvh use this */
  height: 100dvh;     /* the ones that do use this */
}
```

Watch out: in a comma-separated selector list, if a single selector isn't recognized, **the whole rule** is invalid. Don't put a new pseudo-class in the same list as older selectors.

### Feature detection with @supports

```css
.gallery { display: flex; flex-wrap: wrap; }       /* fallback */

@supports (display: grid) {
  .gallery {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(12rem, 1fr));
  }
}

@supports not (aspect-ratio: 1) {
  .video { height: 0; padding-top: 56.25%; }      /* the old way: percentage padding is relative to width, 16:9 */
}

@supports selector(:has(a)) {
  .card:has(img) { padding-top: 0; }              /* if :has is supported */
}
```

The JavaScript equivalent is checks such as `CSS.supports('display', 'grid')` or `'IntersectionObserver' in window`. Trying to identify the browser from the `navigator.userAgent` string (**UA sniffing**) is fragile: the string can be misleading and gives wrong results with new versions. **Detect features, not browsers.**

## Tools: PostCSS, Autoprefixer, Browserslist

- **PostCSS** is a tool that transforms CSS with plugins (you can think of it as Babel for CSS). Tools such as Vite and Next.js usually run it internally.
- **Autoprefixer** is a PostCSS plugin: it looks at caniuse data and automatically adds the vendor prefixes (`-webkit-`, `-moz-`) your target browsers need. You don't write prefixes by hand.
- **Browserslist** defines your target browsers in one place; Autoprefixer, Babel's `preset-env`, and other tools read the same list. The list goes in the `browserslist` field of `package.json` or in a `.browserslistrc` file; each line is a query, and lines are combined with "or":

```text
# .browserslistrc
> 0.5%
last 2 versions
not dead
```

```bash
npx browserslist                       # lists the browser versions the query resolves to
npx update-browserslist-db@latest      # updates the browser usage data
```

### Polyfills vs. transpiling

| | Transpiling | Polyfill |
| --- | --- | --- |
| What it does | Converts new **syntax** into older syntax, at build time | Defines a missing **API** in JavaScript, at runtime |
| Examples | `?.`, `??`, class fields, arrow functions | `Promise`, `fetch`, `Array.prototype.at`, `structuredClone` |
| Tools | Babel, TypeScript, esbuild, SWC | core-js, individual polyfill packages |

Syntax can't be polyfilled: an old engine that sees `?.` can't even parse the file, so the code has to be transformed at build time. A missing function, on the other hand, can be defined at runtime. Polyfills increase bundle size; add only the ones your target list actually needs (Browserslist helps here too).

### Reset vs. normalize

Browsers' default styles (margins, heading sizes, form elements) differ slightly from one another.

- A **reset** (e.g., Eric Meyer's reset) zeroes out almost everything; you start from a clean page, but you also rewrite heading and list styles.
- **Normalize.css** keeps the useful defaults and only fixes inconsistencies between browsers.
- What's common today are small **modern resets** that sit between the two; Bootstrap's **Reboot** is of this kind:

```css
*, *::before, *::after { box-sizing: border-box; }
body { margin: 0; line-height: 1.5; }
img, picture, video, svg { display: block; max-width: 100%; }
input, button, textarea, select { font: inherit; }
```

## Testing

- **DevTools device mode:** simulates viewport size, pixel ratio, touch events, the user agent, and network speed. It's fast, but it's a **simulation**: choosing an iPhone in Chrome doesn't turn the engine into WebKit.
- **Real devices:** the feel of touch, the on-screen keyboard opening, scrolling, performance, and Safari-specific behavior only show up on a real device. Remote debugging: `chrome://inspect` in desktop Chrome for Android, Safari Web Inspector on a Mac for iOS.
- **Cloud testing services:** services such as BrowserStack, Sauce Labs, and LambdaTest give remote access to real device and browser combinations you don't have.
- **Automated tests:** Playwright can run the same tests on Chromium, Firefox, and WebKit; visual regression tests catch layout breakage by comparing screenshots.

## Common differences in Safari

- **Zoom on focus:** iOS Safari zooms the page when a form field with a font size below 16px receives focus. The fix isn't to disable zoom but to give form fields a font size of at least `16px` (`1rem`).
- **`100vh`:** in mobile Safari it can be taller than the visible area because of the toolbars; use `dvh` or `svh` together with a fallback.
- **Prefixes:** some properties worked in Safari only with the `-webkit-` prefix for a long time (such as `backdrop-filter`). Using Autoprefixer with the right target list solves this.
- **Form controls:** the appearance and behavior of elements such as `date`, `select`, and `range` vary by browser; if you need a fully custom look, start with `appearance: none` and style from there.
- **Autoplay:** on iOS, a video needs `muted` and `playsinline` to play automatically within the page.
- **Update pace:** on iOS, Safari updates come with operating system updates, and some users stay on older versions for a long time. Before using a new feature, check the oldest iOS version you support.

## Asked in interviews

- **"What is mobile-first, and why is it preferred?"** Writing the base styles for the small screen and extending with `min-width`. The most constrained device first, content prioritization, fewer styles to undo.
- **"How do you choose breakpoints?"** Where the content breaks; not by a list of devices.
- **"What's the difference between a media query and a container query?"** One looks at the viewport, the other at the component's container; container queries for reusable components.
- **"What's the difference between progressive enhancement and graceful degradation?"** Building up from the base versus degrading down from the full experience. I prefer progressive enhancement because it guarantees core functionality.
- **"What do you do if a feature is missing in some browsers?"** I check caniuse; in CSS, a fallback value and `@supports`; in JavaScript, feature detection and a polyfill if needed. I don't do UA sniffing.
- **"What's the difference between a polyfill and transpiling?"** Syntax is converted at build time; a missing API is defined at runtime.
- **"How does Autoprefixer decide which prefixes to add?"** Based on the target browsers in Browserslist and caniuse data.
- **"The page is broken on an iPhone but looks fine in Chrome's device mode; why?"** Device mode is Blink; the iPhone runs WebKit. I test on a real device or in WebKit; `100vh`, zoom on form fields below 16px, missing prefixes, and safe areas are the first places I look.

## Summary

- The viewport meta tag, fluid layouts, flexible media, and media queries are the foundation of responsive design.
- Mobile-first: base styles for the small screen, extending with `min-width`; breakpoints are chosen by content.
- `clamp()` gives fluid typography, `auto-fit` + `minmax` a grid without media queries, and container queries responsive behavior at the component level.
- Query input capabilities, not screen size (`hover`, `pointer`); keep touch targets large and manage safe areas with `env()`.
- Detect features, not browsers: fallback values, `@supports`, polyfills. Autoprefixer and Browserslist manage prefixes and targets.
- Device mode isn't enough: test on real devices, especially iOS Safari, or with cloud testing services.
