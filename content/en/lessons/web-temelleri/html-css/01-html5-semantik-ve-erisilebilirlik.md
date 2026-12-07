---
title: HTML5 Semantics and Accessibility
summary: The document skeleton, semantic elements and heading hierarchy, forms with built-in validation, responsive images and media, the first rule of ARIA, keyboard access and color contrast, script loading (defer, async, module), and SEO basics.
---

Job listings mention "HTML5" in a single word, but interviews don't ask you to recite tags. The real question is: "How do a screen reader, someone using only a keyboard, and a search engine see this page?" HTML carries the page's **meaning**; appearance is CSS's job and behavior is JavaScript's. Getting the meaning right makes accessibility, SEO, and maintenance easier all at once.

## The document skeleton

```html
<!DOCTYPE html>
<html lang="tr">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Siparişlerim | Mağaza</title>
  <meta name="description" content="Siparişlerinizi takip edin, iade ve iptal işlemlerini yapın.">
  <link rel="stylesheet" href="/styles.css">
  <script src="/app.js" defer></script>
</head>
<body>
  ...
</body>
</html>
```

- **`<!DOCTYPE html>`** puts the browser into **standards mode**. Without it, the browser switches to **quirks mode** for compatibility with old pages; the box model and some layout rules then follow old, inconsistent behavior.
- **`lang`** lets screen readers choose the right pronunciation, lets the browser offer translation, and drives language rules such as hyphenation.
- **`charset`** must come at the very start of the document (within the first 1024 bytes); otherwise characters such as Turkish letters can be garbled.
- Without **`viewport`**, mobile browsers render the page as a wide desktop page and shrink it. The details are in the responsive design lesson.

## Semantic elements

`<div>` and `<span>` carry no meaning; they exist only for grouping. Semantic elements tell the browser and assistive technologies what **role** the content plays:

| Element | Meaning | Implicit ARIA role |
| --- | --- | --- |
| `<header>` | The introductory part of the page or a section: logo, title | `banner` at page level |
| `<nav>` | The main navigation links | `navigation` |
| `<main>` | The page's main content; only one visible per page | `main` |
| `<article>` | Self-contained content that makes sense on its own and could be shared alone: a blog post, a product card, a comment | `article` |
| `<section>` | A thematic section with a heading | `region` if it has an accessible name |
| `<aside>` | Content indirectly related to the main content: a sidebar, related links | `complementary` |
| `<footer>` | The bottom part of the page or a section: copyright, contact | `contentinfo` at page level |

```html
<body>
  <header>
    <a href="/" class="logo">Mağaza</a>
    <nav aria-label="Ana menü">
      <ul>
        <li><a href="/urunler">Ürünler</a></li>
        <li><a href="/siparisler" aria-current="page">Siparişlerim</a></li>
      </ul>
    </nav>
  </header>

  <main>
    <h1>Siparişlerim</h1>
    <article>
      <h2>Sipariş #1042</h2>
      <p>3 ürün · <time datetime="2026-11-28">28 Kasım</time></p>
    </article>
  </main>

  <aside>
    <h2>Yardım</h2>
    ...
  </aside>

  <footer>© Mağaza</footer>
</body>
```

Why it matters:

- Screen reader users jump between landmarks and headings with shortcuts. If everything is a `div`, the page is a flat pile of text.
- Search engines understand the main content and the structure more easily.
- The code becomes readable: `<header>` instead of `<div class="header">`.

Telling `article`, `section`, and `div` apart: if the content would make sense on its own on another site, it's an `article`; if it groups one topic under a heading, it's a `section`; if you're only wrapping things for styling or layout, it's a `div`.

## Heading hierarchy

- `h1`–`h6` should read like a **table of contents**. Don't skip levels (an `h4` doesn't follow an `h2`).
- Don't choose a heading level by its looks; CSS sets the size. "An `h4` so it looks small" is wrong.
- A page usually has a single `h1` that states what the page is about.
- The HTML5 specification once had an "outline algorithm" that allowed a fresh `h1` inside every `section`, but browsers and screen readers never implemented it, and it was removed from the specification. Always give levels explicitly, in the correct order.

## Forms and built-in validation

```html
<form action="/kayit" method="post">
  <label for="email">E-posta</label>
  <input id="email" name="email" type="email" autocomplete="email" required>

  <label for="phone">Telefon</label>
  <input id="phone" name="phone" type="tel" pattern="05[0-9]{9}"
         aria-describedby="phone-hint">
  <p id="phone-hint">05 ile başlayan 11 haneli numara</p>

  <fieldset>
    <legend>Teslimat</legend>
    <label><input type="radio" name="delivery" value="cargo" checked> Kargo</label>
    <label><input type="radio" name="delivery" value="store"> Mağazadan teslim</label>
  </fieldset>

  <label for="password">Şifre</label>
  <input id="password" name="password" type="password"
         autocomplete="new-password" minlength="8" required>

  <button type="submit">Kayıt ol</button>
</form>
```

What you need to know:

- **The right `type` gives you features for free:** `email` and `url` validate the format; `number`, `date`, `range`, and `color` provide specialized controls; `email` and `tel` open a suitable keyboard on mobile (`tel` doesn't validate the format, which is why `pattern` is added).
- **Constraints:** `required`, `minlength`/`maxlength`, `min`/`max`/`step`, `pattern`. `pattern` must match the **entire** value; there's no need to write `^` and `$`.
- **The label relationship:** the `label`'s `for` value must match the input's `id`, or the input must sit inside the `label`. That way a screen reader announces the field's name, and clicking the label focuses the field. **`placeholder` is not a label:** it disappears once you start typing and has low contrast.
- Name groups of radio buttons and checkboxes with `fieldset` + `legend`.
- `autocomplete` values (`email`, `current-password`, `new-password`, `one-time-code`) let the browser and password managers fill fields in correctly.
- The default type of a `<button>` inside a form is **`submit`**. Write `type="button"` on buttons that shouldn't submit the form.
- In CSS, state is styled with `:valid` and `:invalid`. `:invalid` also matches empty required fields as soon as the page loads; `:user-invalid`, which matches only after the user has interacted with the field, gives a better experience.
- On the JavaScript side there's the **Constraint Validation API**: `input.checkValidity()`, `input.validity.valueMissing`, `input.setCustomValidity('...')`. If you build your own error UI, you can add `novalidate` to the form and use this API.

Client-side validation is for user experience; sending a request from outside the browser is easy. **The server always validates again.**

## Media

```html
<!-- Informative image: the alt text describes the content -->
<img src="grafik.png" alt="Kasım satışları Ekim'e göre yüzde 12 arttı" width="800" height="450">

<!-- Decorative image: empty alt, screen readers skip it -->
<img src="ayrac.svg" alt="">

<!-- Resolution switching: the browser downloads the right file for the screen and pixel density -->
<img src="canta-800.jpg"
     srcset="canta-400.jpg 400w, canta-800.jpg 800w, canta-1600.jpg 1600w"
     sizes="(min-width: 1024px) 33vw, 100vw"
     alt="Kırmızı deri sırt çantası" width="800" height="800" loading="lazy">

<!-- Art direction: a different crop on wide screens -->
<picture>
  <source media="(min-width: 768px)" srcset="kapak-genis.jpg">
  <img src="kapak-dar.jpg" alt="Kış koleksiyonu">
</picture>

<!-- Format fallback: the first supported source wins, img is the required last fallback -->
<picture>
  <source srcset="kapak.avif" type="image/avif">
  <source srcset="kapak.webp" type="image/webp">
  <img src="kapak.jpg" alt="Kış koleksiyonu">
</picture>

<video controls preload="metadata" poster="tanitim.jpg">
  <source src="tanitim.webm" type="video/webm">
  <source src="tanitim.mp4" type="video/mp4">
  <track kind="captions" src="tanitim.tr.vtt" srclang="tr" label="Türkçe">
</video>
```

- Every `img` needs an `alt`. If the image carries information, describe the information (don't add the word "image"); if it's purely decorative, write `alt=""`. If `alt` is missing entirely, some screen readers read out the file name.
- `width` and `height` let the browser know the aspect ratio before the image arrives, so content doesn't shift when it loads (CLS).
- The `w` descriptors in `srcset` are the files' actual widths; `sizes` says how much space the image will take on screen. The browser combines both with the device's pixel density to choose. For fixed-size images, `1x` and `2x` descriptors are enough.
- `loading="lazy"` defers off-screen images. Don't lazy-load the large image that's visible first on the page (the LCP image).
- Browsers generally block videos with sound from playing on their own; autoplay needs `autoplay muted playsinline`. Add captions with `track` for deaf and hard-of-hearing users.

## Accessibility

Accessibility (a11y) means the page is usable by everyone, including people who use a screen reader, only a keyboard, screen magnification, or voice control. The yardstick is the **WCAG** guidelines; projects and regulations usually target level **AA**.

### The first rule of ARIA

> If a native HTML element already provides the meaning and behavior you need, use it instead of adding ARIA.

ARIA only adds **meaning** to the accessibility tree; it doesn't add **behavior**. A `div` with `role="button"` tells the screen reader "button", but it can't be focused with the keyboard and doesn't respond to Enter and Space.

```html
<!-- Bad: not focusable, doesn't work with the keyboard, no role -->
<div class="btn" onclick="save()">Kaydet</div>

<!-- Fixing it by hand: role, focus, and key handling each needed separately -->
<div class="btn" role="button" tabindex="0" onclick="save()" onkeydown="...">Kaydet</div>

<!-- Correct: all built in -->
<button type="button" onclick="save()">Kaydet</button>
```

Where ARIA is genuinely needed: components with no native equivalent (tabs, comboboxes) and changing state information.

```html
<button aria-expanded="false" aria-controls="filters">Filtreler</button>
<button aria-label="Sepeti kapat"><svg aria-hidden="true">...</svg></button>
<div role="status">Ürün sepete eklendi</div>   <!-- read by the screen reader when its content changes -->
```

A live region (`role="status"`, `aria-live`) must be on the page **before** its content changes; a region inserted together with the message is usually not announced. Remember: bad ARIA is worse than no ARIA.

### Keyboard and focus

- Every interaction must be possible with the keyboard: Tab to move forward, Shift+Tab to move back, Enter/Space to activate, Esc to close.
- Use `button` for actions and `a href` for navigation. Both are focusable and respond to the right keys.
- `tabindex="0"` adds an element to the natural tab order; `tabindex="-1"` makes it focusable only from code (`element.focus()`). **Avoid positive `tabindex`**; it breaks the order.
- Don't remove the focus indicator. If you write `outline: none`, put a visible style in its place; `:focus-visible` shows the indicator when the user arrives by keyboard.
- When a modal opens, focus must move into it, stay inside it, and return to the button that opened it when it closes. The native `<dialog>` element does much of this itself when opened with `showModal()`.
- Add a "Skip to content" link (skip link) at the top of the page to jump past long menus.

### Color and contrast

- WCAG AA: at least **4.5:1** for normal text, **3:1** for large text (roughly 24px, or roughly 18.5px and up if bold), and **3:1** for UI elements such as button borders and focus rings.
- Don't convey information **by color alone**: mark an invalid field not just with a red border but also with text and an icon.
- Respect the user's preferences: enlarged browser text size, `prefers-reduced-motion`, `prefers-color-scheme`.

Testing: the accessibility tree and contrast checker in DevTools, automated tools such as Lighthouse and axe, and, most importantly, navigating the page with the keyboard without touching the mouse and with a screen reader (NVDA, VoiceOver). Automated tools catch only some of the problems.

## Script loading: defer, async, module

When the parser sees a plain `<script src>`, it stops parsing the HTML, downloads the file, runs it, and then continues. That's why scripts used to be placed at the end of `body`.

```html
<script src="a.js"></script>                <!-- blocks parsing -->
<script src="b.js" defer></script>          <!-- downloads in parallel, runs in order after parsing finishes -->
<script src="c.js" async></script>          <!-- downloads in parallel, runs as soon as it arrives; order not guaranteed -->
<script type="module" src="d.js"></script>  <!-- behaves like defer by default -->
```

| | Download | When it runs | Order | Good for |
| --- | --- | --- | --- | --- |
| No attribute | Stops parsing | Immediately | Document order | Almost never |
| `defer` | Parallel | After parsing finishes, before `DOMContentLoaded` | Document order | Application code, anything that touches the DOM |
| `async` | Parallel | As soon as it arrives (briefly interrupts parsing) | Not guaranteed | Independent scripts: analytics, ads |
| `type="module"` | Parallel | Like `defer` (`async` can also be added) | Document order | Modern ES modules |

`defer` and `async` only take effect on scripts that have a `src`. CSS, on the other hand, is **render-blocking**: the page isn't painted until the stylesheet arrives. Keep critical styles small, and request important resources early with `<link rel="preload">` and `<link rel="preconnect">`.

## SEO basics

- **`<title>`** and **`<meta name="description">`**: the title and description shown in search results. They should be unique and descriptive on every page.
- **Semantic structure and headings**: they describe the content's topic and hierarchy.
- **Meaningful link text**: "read the return policy" instead of "click here". Use real `<a href>` links for navigation; search engine bots can't follow elements that navigate only through `onclick`.
- **`alt` text** is also used in image search.
- **`<link rel="canonical">`**: if the same content is reachable from several URLs, it declares the primary one.
- **Structured data** (the schema.org vocabulary, in JSON-LD format): can get information such as product, price, and rating shown as rich results.
- Manage which pages get crawled and indexed with **`robots.txt`**, **`sitemap.xml`**, and `<meta name="robots" content="noindex">`.
- **Open Graph** tags (`og:title`, `og:image`) are for the share preview on social media; they don't directly affect ranking.
- **Performance**: Core Web Vitals (LCP, INP, CLS) are one of the ranking signals.
- **Single-page applications**: if content is produced only by JavaScript, some bots may not see it; for important pages, server-side rendering (SSR) or static generation is safer.

## Asked in interviews

- **"What is semantic HTML, and why does it matter?"** Using elements that describe the content's role. Accessibility (navigating by landmarks and headings), SEO, and readable code.
- **"What's the difference between `section`, `article`, and `div`?"** Self-contained content is an `article`, a thematic section with a heading is a `section`, a meaningless wrapper is a `div`.
- **"What's the difference between `defer` and `async`?"** Both download in parallel. `defer` runs in document order once parsing finishes; `async` runs as soon as it arrives, in no particular order.
- **"What's wrong with a clickable `div`?"** It isn't focusable, doesn't work with the keyboard, and doesn't tell the screen reader it's a button. I use a `button`.
- **"What is the first rule of ARIA?"** If a native element does the job, use it instead of ARIA. Bad ARIA is worse than no ARIA.
- **"When is `alt` left empty?"** When the image is purely decorative. If it carries information, the alt describes that information.
- **"What happens if we leave out the DOCTYPE?"** The browser switches to quirks mode; the box model and layout follow old behavior.
- **"How do you test a page's accessibility?"** Navigating with the keyboard, a screen reader, a contrast check, Lighthouse and axe. Automated tools alone aren't enough.

## Summary

- The DOCTYPE sets standards mode, `lang` the language, `charset` the encoding, and `viewport` mobile scaling.
- `div` carries no meaning; `header`, `nav`, `main`, `article`, `section`, `aside`, and `footer` carry roles. Don't skip heading levels.
- With the right `type`, `required`, `pattern`, and `label`, forms get validation and accessibility for free; the server still validates.
- For images: `alt`, `width`/`height`, `srcset`/`sizes`; `picture` for art direction and format fallbacks.
- Native element first, then ARIA. Everything must work with the keyboard, focus must be visible, and contrast must meet AA.
- Use `defer` or `type="module"` for scripts; `async` for independent scripts.
