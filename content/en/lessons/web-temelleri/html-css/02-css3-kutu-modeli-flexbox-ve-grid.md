---
title: The Cascade, the Box Model, Flexbox, and Grid
summary: The cascade, specificity, and inheritance, the box model and margin collapsing, display and position, stacking contexts and z-index, layout with Flexbox and Grid, units, CSS variables, performant animations, and common CSS interview questions.
---

CSS interviews ask two kinds of questions: "Why is this element sitting here?" (the cascade, the box model, positioning) and "Build this layout" (Flexbox, Grid). Both come down to a handful of core rules. Someone who knows these rules works in CSS with reasons, not trial and error.

## The cascade: which rule wins?

When several rules set the same property on an element, the browser looks at the following, in order:

1. **Origin and importance:** browser defaults < user styles < author (your) styles. `!important` reverses this order.
2. **Inline styles:** the `style="..."` attribute beats every rule with a selector.
3. **Layers (`@layer`):** the layer defined later wins; styles not placed in any layer beat all layered styles.
4. **Specificity.**
5. **Source order:** if everything else is equal, the one written later wins.

```css
@layer base, components;            /* the layer order is set here */

@layer components {
  .button { background: navy; }     /* wins: layer order comes before specificity */
}

@layer base {
  #save { background: gray; }
}
```

### Specificity

Specificity is a three-column number: **(ID, class, type)**.

| Selector part | Column |
| --- | --- |
| `#id` | ID |
| `.class`, `[type="text"]`, pseudo-classes such as `:hover` and `:focus` | Class |
| Type selectors such as `div` and `a`, and pseudo-elements such as `::before` | Type |
| `*`, combinators (`>`, `+`, `~`, space), `:where()` | Not counted |

```css
a                          /* (0, 0, 1) */
.nav a                     /* (0, 1, 1) */
ul li.active a:hover       /* (0, 2, 3) */
#menu .item                /* (1, 1, 0) */
input[type="email"]:focus  /* (0, 2, 1) */
:is(#a, .b) p              /* (1, 0, 1): :is takes the value of its most specific argument */
:where(#a, .b) p           /* (0, 0, 1): :where is always 0 */
```

The comparison runs left to right, column by column: **one ID beats any number of classes**; not even eleven classes can beat one ID. `:is()`, `:not()`, and `:has()` aren't counted themselves; they take the value of their most specific argument.

Practical rules: don't use ID selectors for styling, keep specificity low and flat (single-class naming such as BEM achieves this), and don't use `!important` except for utility classes and overriding third-party styles.

### Inheritance

Some properties are **inherited** from parent to child: mostly text-related ones (`color`, `font-family`, `font-size`, `line-height`, `text-align`, `visibility`, `cursor`). Box-related ones aren't inherited (`margin`, `padding`, `border`, `background`, `width`, `display`).

Keywords: `inherit` (take it from the parent), `initial` (the property's initial value from the specification), `unset` (`inherit` for inherited properties, `initial` for the rest), `revert` (go back to the browser's default style). Form elements don't inherit the font because of browser styles; that's why most resets include `button, input { font: inherit; }`.

## The box model

Every element is a box. From the inside out: **content → padding → border → margin**.

```css
.card {
  width: 300px;
  padding: 20px;
  border: 1px solid #ddd;
}
/* content-box (default): rendered width 300 + 2*20 + 2*1 = 342px */
/* border-box: rendered width 300px, content 300 - 40 - 2 = 258px */

*, *::before, *::after {
  box-sizing: border-box;
}
```

With the default `content-box`, `width` is only the content's width; padding and border are added on top. With `border-box`, `width` is the whole box, border included. Because it makes the math easier, nearly every project has the rule above. Margin is not part of the width in either case.

### Margin collapsing

In some situations, the **vertical** margins of block elements don't add up; they collapse to **the larger one**:

```css
h2 { margin-bottom: 24px; }
p  { margin-top: 16px; }
/* When they follow each other, the gap is 24px, not 40px */
```

It happens in three cases: between adjacent siblings; between a parent and its first or last child (if there's no border, padding, or content between them, the child's margin "leaks" outside the parent); and in an empty block, between its own top and bottom margins.

Where it doesn't happen: horizontal margins, Flexbox and Grid items, floats, absolutely positioned elements, and between a parent that establishes a new block formatting context (BFC) and its children (`display: flow-root`, `overflow: hidden`, and so on). When layouts are built with Flexbox or Grid and `gap`, margin collapsing largely stops being a concern.

## display and position

| `display` | Behavior |
| --- | --- |
| `block` | Takes the full line, stacks vertically; `width`/`height` apply |
| `inline` | Flows like text; `width`/`height` are ignored, vertical margins don't affect layout |
| `inline-block` | Flows within the line but accepts size and margin |
| `flex` / `grid` | Sets up a Flexbox or Grid layout for its children |
| `none` | The element isn't rendered at all, takes no space, and is removed from the accessibility tree too |

A frequently asked difference: `display: none` takes no space; `visibility: hidden` is invisible but keeps its space (both are hidden from screen readers); `opacity: 0` is invisible but keeps its space, is clickable, and is read by screen readers.

The `position` values:

- **`static`** (default): normal flow. `top`/`left` have no effect, and neither does `z-index` (except on Flex and Grid items).
- **`relative`**: stays in its normal place and keeps its space; `top`/`left` shift it visually. Its main use is to be the **reference** for `absolute` elements inside it.
- **`absolute`**: taken out of the flow; its position is calculated relative to the nearest ancestor whose `position` isn't `static` (if there is none, the initial containing block, in practice the top of the page).
- **`fixed`**: taken out of the flow, stays fixed relative to the viewport, and doesn't move on scroll. The trap: if an ancestor has `transform`, `filter`, or `perspective`, it's positioned relative to that ancestor instead.
- **`sticky`**: stays in the normal flow until it reaches the scroll threshold (such as `top: 0`), then sticks, but only **within its parent's bounds**. When it doesn't work, usually either no threshold (`top`) was given or an ancestor has `overflow: hidden/auto` (it then sticks relative to that box).

```css
.card { position: relative; }
.card .badge {
  position: absolute;
  top: 8px;
  right: 8px;              /* relative to the top-right corner of .card */
}

.table-header {
  position: sticky;
  top: 0;                  /* stays stuck at the top while scrolling */
}
```

## Stacking contexts and z-index

`z-index` only orders elements within the **same stacking context**. A stacking context places everything inside it into its parent context as a single layer; an element inside it can't escape its context, even with `z-index: 9999`.

The main things that create a stacking context:

- The root element (`html`)
- `position` set to `relative` or `absolute` with a `z-index` other than `auto`
- `position: fixed` or `sticky`
- Flex and Grid items whose `z-index` isn't `auto`
- `opacity` below 1, `transform`, `filter`, `isolation: isolate`, or `will-change` for one of these

```html
<header style="position: relative; z-index: 2">...</header>
<div class="content" style="position: relative; z-index: 1">
  <div class="modal" style="position: fixed; z-index: 9999">...</div>   <!-- still ends up below the header -->
</div>
```

The modal is trapped inside the context of `.content`, which has `z-index: 1`; seen from outside, the whole of `.content` is 1 and sits below 2. Solutions: make the modal a direct child of `body` in the DOM (a portal in React), remove unnecessary stacking contexts, or create the context deliberately at a component boundary with `isolation: isolate`. A `<dialog>` opened with `showModal()` and popovers are drawn in the browser's top layer, so they aren't affected by this problem.

## Flexbox

Flexbox is a **one-dimensional** layout: it lays items out along a single axis.

- The **main axis** is set by `flex-direction` (default `row`: horizontal). `justify-content` aligns along the main axis.
- The **cross axis** is perpendicular to it. `align-items` aligns along the cross axis (default `stretch`).
- With `flex-direction: column`, the axes swap: `justify-content` now controls the vertical direction.

```css
.toolbar {
  display: flex;
  align-items: center;
  gap: 12px;
}
.toolbar .search { flex: 1; }          /* takes all the remaining space */
.toolbar .logo   { flex: none; }       /* doesn't grow or shrink */

.cards {
  display: flex;
  flex-wrap: wrap;                     /* whatever doesn't fit moves to the next line */
  gap: 16px;
}
.cards > * { flex: 1 1 240px; }        /* start at 240px, grow if there's room */
```

The `flex` shorthand means `flex-grow flex-shrink flex-basis`:

| Written as | Expands to | Meaning |
| --- | --- | --- |
| Default | `0 1 auto` | Doesn't grow, shrinks if needed, sized by its content |
| `flex: 1` | `1 1 0%` | Shares free space equally; equal columns regardless of content |
| `flex: auto` | `1 1 auto` | Grows, but takes its content size first; columns may not be equal |
| `flex: none` | `0 0 auto` | Fixed, at its content size |

A common trap: the default `min-width` of flex items is `auto`, meaning they can't get smaller than their content. A long URL or text with `white-space: nowrap` overflows the container. The fix is to give the item `min-width: 0` (`min-height: 0` in the column direction).

```css
.center {
  display: flex;
  justify-content: center;   /* main axis: horizontal */
  align-items: center;       /* cross axis: vertical */
}
```

## Grid

Grid is a **two-dimensional** layout: it defines rows and columns together.

```css
.layout {
  display: grid;
  grid-template-columns: 240px 1fr;            /* fixed sidebar, the rest is content */
  grid-template-rows: auto 1fr auto;
  grid-template-areas:
    "header  header"
    "sidebar main"
    "footer  footer";
  min-height: 100dvh;
  gap: 16px;
}
.layout > header { grid-area: header; }
.layout > aside  { grid-area: sidebar; }
.layout > main   { grid-area: main; }
.layout > footer { grid-area: footer; }

.gallery {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
  gap: 16px;
}
```

- **`fr`** is a share of the free space: `1fr 2fr` splits the remaining space 1 to 2. `1fr` actually means `minmax(auto, 1fr)`, so a column can't be narrower than its content; if long content is widening a column, write `minmax(0, 1fr)`.
- **`repeat(3, 1fr)`** produces three equal columns.
- **`minmax(200px, 1fr)`** means at least 200px, at most one share.
- **`grid-column: 1 / -1`** stretches an item from the first line to the last, across the whole row.
- **`grid-template-areas`** writes the layout like a visual map; in a responsive layout, changing just this map is often enough.

### auto-fill vs. auto-fit

Both produce "as many columns as fit". The difference shows when the items aren't enough to fill a row:

- **`auto-fill`** **keeps** the empty columns: with 2 items and room for 5 columns, the items stay around 200px and there's empty space on the right.
- **`auto-fit`** **collapses** the empty columns to zero: the 2 items share the remaining space and grow.

In lists that always have many items, you won't see a difference. If you want card widths to stay consistent even with few items, use `auto-fill`; if you want the items to fill the row, use `auto-fit`.

### Flexbox or Grid?

| | Flexbox | Grid |
| --- | --- | --- |
| Dimensions | One axis | Two axes |
| Approach | Content out: the items determine the sizes | Layout in: the container determines the grid |
| Typical use | Toolbars, menus, button groups, aligning items | Page skeletons, card grids, form layouts |

They aren't rivals: the page skeleton can be Grid and the components inside it Flexbox. If rows and columns must line up together, choose Grid.

## Units

| Unit | Relative to | Note |
| --- | --- | --- |
| `px` | The CSS pixel | Not a device pixel; on a high-DPI screen one CSS pixel corresponds to several device pixels |
| `em` | The element's own `font-size` (the parent's, when used in `font-size` itself) | Compounds when nested |
| `rem` | The root (`html`) element's `font-size` | Respects the user's browser text size setting; a good default for font sizes |
| `%` | Usually the containing block | Even vertical `padding`/`margin` percentages are relative to the **width** |
| `vw` / `vh` | 1% of the viewport | On mobile, `100vh` can be taller than the visible area because of the address bar that shows and hides |
| `svh` / `lvh` / `dvh` | The small, large, and dynamic viewport | `100dvh` or `100svh` for full-screen sections |
| `ch` | The width of the "0" character | Readable line length: `max-width: 65ch` |

```css
html { font-size: 100%; }                 /* the user's setting, usually 16px */
.card { padding: 1.5rem; }
.card h3 { font-size: 1.25rem; margin-bottom: 0.5em; }   /* the margin follows the heading's own size */
```

## Custom properties (CSS variables)

```css
:root {
  --color-primary: #2563eb;
  --space: 1rem;
}
[data-theme="dark"] {
  --color-primary: #60a5fa;           /* same name, different value in the dark theme */
}
.button {
  background: var(--color-primary);
  padding: calc(var(--space) / 2) var(--space);
  border-radius: var(--radius, 4px);  /* 4px if --radius is undefined */
}
```

How they differ from Sass variables: a Sass variable turns into a fixed value at compile time; a custom property lives **at runtime**, follows the cascade and inheritance, can be redefined in a subtree, and can be changed from JavaScript (`element.style.setProperty('--space', '2rem')`). It's the core tool for theme switching and design tokens.

## Transitions, animations, and performance

```css
.button {
  transition: background-color 150ms ease, transform 150ms ease;
}
.button:hover { transform: translateY(-2px); }

@keyframes fade-in {
  from { opacity: 0; transform: translateY(8px); }
  to   { opacity: 1; transform: none; }
}
.toast { animation: fade-in 200ms ease-out both; }

@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after {
    animation-duration: 0.01ms !important;
    transition-duration: 0.01ms !important;
  }
}
```

When the browser reflects a change on screen, it roughly follows these steps: **style → layout → paint → composite (combining layers)**.

- Changing `width`, `height`, `top`, `left`, or `margin` triggers **layout** again; it's the most expensive step and can affect other elements too.
- `color`, `background`, and `box-shadow` trigger **paint**.
- `transform` and `opacity` are, in most cases, handled only in the **composite** step and run smoothly on the GPU.

So use `transform: translate()` instead of `left` for movement, and `opacity` for fading in and out. Add `will-change: transform` only to elements that will actually be animated, and sparingly; every layer costs memory. Don't write `transition: all`; properties you didn't intend get animated too. Respect `prefers-reduced-motion` for users who are sensitive to motion.

## Asked in interviews

- **"How do you center a div horizontally and vertically?"** On the parent, `display: grid; place-items: center;` or `display: flex; justify-content: center; align-items: center;`. With positioning: `position: absolute; top: 50%; left: 50%; transform: translate(-50%, -50%);`. Horizontally only, for a block with a known width: `margin-inline: auto`.
- **"What's the specificity of this selector?"** Count the (ID, class, type) columns: `#nav ul li.active > a:hover` = (1, 2, 3). The columns are compared from the left.
- **"Why doesn't `z-index: 9999` work?"** The element isn't positioned, or one of its ancestors has created its own stacking context; `z-index` is only compared within the same context.
- **"What does `box-sizing: border-box` do?"** It includes padding and border in `width`.
- **"What's the difference between `em` and `rem`?"** `em` is relative to the element's font size and compounds when nested; `rem` is relative to the root only.
- **"What's the difference between `display: none`, `visibility: hidden`, and `opacity: 0`?"** Compare them in terms of taking up space, clickability, and screen readers.
- **"What does `flex: 1` mean?"** `1 1 0%`: it grows, it shrinks, and its basis is zero; in other words, free space is shared equally.
- **"How do you make an animation smooth?"** With `transform` and `opacity`; I don't animate properties that trigger layout.

## Summary

- Cascade order: origin and importance, inline styles, layers, specificity, source order. Specificity (ID, class, type) is compared from the left.
- With `box-sizing: border-box`, `width` is the whole box. Vertical margins collapse in block flow; they don't in Flex and Grid.
- `absolute` is positioned relative to the nearest positioned ancestor, `fixed` relative to the viewport; `sticky` sticks within its parent.
- `z-index` only works within the same stacking context; properties such as `opacity` and `transform` open a new context.
- Flexbox is one axis, Grid is two. `flex: 1` = `1 1 0%`; `auto-fit` collapses empty columns, `auto-fill` keeps them.
- `rem` for font sizes, `dvh` for full-screen sections, CSS variables for themes, `transform` and `opacity` for animation.
