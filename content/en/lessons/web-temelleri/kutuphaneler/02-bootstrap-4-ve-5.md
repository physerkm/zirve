---
title: Bootstrap 4 and 5
summary: The grid system and breakpoints, common components and their JavaScript behavior, the differences between Bootstrap 4 and 5, customization with Sass and CSS variables, accessibility, using it with React, a comparison with Tailwind, and a migration checklist.
---

Bootstrap is the CSS framework you run into most often in enterprise web applications. Many projects have Bootstrap 4 and 5 living side by side, which is why job listings mention them together as "Bootstrap 4/5". The interview questions are usually about how the grid works, the differences between the two versions, and "how do you customize Bootstrap without sprinkling `!important` everywhere?"

## What does Bootstrap offer?

- **Reboot:** a base layer that smooths out differences in default styles across browsers.
- **Layout:** containers, a 12-column flexbox grid, breakpoints.
- **Components:** ready-made pieces such as buttons, cards, forms, navbar, modal, dropdown, and toast. Some are CSS only; the interactive ones have a JavaScript plugin.
- **Utility classes:** single-purpose classes such as `mt-3`, `d-flex`, `text-center`, and `fw-bold`.
- **Sass sources and CSS variables:** for customizing the theme at build time or at runtime.

It's installed from a CDN or with `npm install bootstrap`. `bootstrap.bundle.min.js` includes Popper, which is needed to position dropdowns and tooltips; `bootstrap.min.js` doesn't.

## The grid system

The grid has three layers: the **container** sets the width and horizontal padding, the **row** gathers the columns into a flex line, and the **col** elements share the row's 12 units.

| Breakpoint | Class infix | Width it applies to |
| --- | --- | --- |
| xs | none (`col-6`) | every width, including < 576px |
| sm | `sm` | ≥ 576px |
| md | `md` | ≥ 768px |
| lg | `lg` | ≥ 992px |
| xl | `xl` | ≥ 1200px |
| xxl | `xxl` | ≥ 1400px (Bootstrap 5 only) |

```html
<div class="container">
  <div class="row g-3">
    <div class="col-12 col-md-6 col-lg-4">Ürün 1</div>
    <div class="col-12 col-md-6 col-lg-4">Ürün 2</div>
    <div class="col-12 col-md-6 col-lg-4">Ürün 3</div>
  </div>
</div>
```

The classes are **mobile-first**: `col-md-6` means "6/12 width at 768px and **above**", and it stays in effect until a larger class overrides it. In the example above, the products stack on a phone, sit two per row on a tablet, and three per row on a desktop.

- `.col` gives equal-width columns, `.col-auto` gives a width that fits the content. `.row-cols-md-3` splits each child of the row into thirds.
- `.offset-md-2` shifts a column, `.order-lg-first` changes the visual order (screen readers and tab order follow the DOM order).
- `.container` takes a fixed max width at each breakpoint, `.container-fluid` is always 100%, and `.container-lg` is 100% up to lg.
- For a nested grid, open a new `.row` inside a `.col`. Visibility classes such as `.d-none .d-lg-block` work with the same mobile-first logic.

The **gutter** (the space between columns) is created with horizontal padding on the columns and a negative margin on the row. In Bootstrap 4 it is 30px; it can't be adjusted with classes (only changed through Sass), and it can be removed entirely with `.no-gutters`. In Bootstrap 5 the default is `1.5rem`, and it's adjusted from 0 to 5 with the `g-*`, `gx-*` (horizontal), and `gy-*` (vertical) classes on the row; `.g-0` replaces `.no-gutters`.

## Common components and their JavaScript behavior

The **navbar** uses the collapse plugin to fold the menu on narrow screens:

```html
<nav class="navbar navbar-expand-lg bg-light">
  <div class="container">
    <a class="navbar-brand" href="/">Zirve</a>
    <button class="navbar-toggler" type="button"
            data-bs-toggle="collapse" data-bs-target="#mainNav"
            aria-controls="mainNav" aria-expanded="false" aria-label="Menüyü aç/kapat">
      <span class="navbar-toggler-icon"></span>
    </button>
    <div class="collapse navbar-collapse" id="mainNav">
      <ul class="navbar-nav ms-auto">
        <li class="nav-item"><a class="nav-link active" aria-current="page" href="/">Ana sayfa</a></li>
        <li class="nav-item"><a class="nav-link" href="/dersler">Dersler</a></li>
      </ul>
    </div>
  </div>
</nav>
```

`navbar-expand-lg` keeps the menu expanded at lg and above and collapsed below it. The JavaScript also updates `aria-expanded` on click.

The **modal** opens declaratively with `data-bs-toggle="modal"` or from code:

```html
<button type="button" class="btn btn-danger" data-bs-toggle="modal" data-bs-target="#confirmModal">Sil</button>

<div class="modal fade" id="confirmModal" tabindex="-1" aria-labelledby="confirmTitle" aria-hidden="true">
  <div class="modal-dialog">
    <div class="modal-content">
      <div class="modal-header">
        <h2 class="modal-title fs-5" id="confirmTitle">Emin misiniz?</h2>
        <button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Kapat"></button>
      </div>
      <div class="modal-body">Bu işlem geri alınamaz.</div>
    </div>
  </div>
</div>
```

```javascript
// Bootstrap 5: no jQuery needed
const modalEl = document.getElementById('confirmModal');
const modal = new bootstrap.Modal(modalEl);
modal.show();
modalEl.addEventListener('hidden.bs.modal', () => resetForm());

// Bootstrap 4: jQuery plugin
$('#confirmModal').modal('show');
$('#confirmModal').on('hidden.bs.modal', () => resetForm());
```

The event names (`show.bs.modal`, `shown.bs.modal`, `hide.bs.modal`, `hidden.bs.modal`) are the same in both versions; `show` fires before the transition, `shown` after the transition animation finishes. In current 5.x releases you can use `bootstrap.Modal.getOrCreateInstance(el)` to avoid creating a second instance for the same element.

The **card** is CSS only: `.card`, `.card-body`, `.card-title`, `.card-img-top`. **Tooltips and popovers**, on the other hand, **don't initialize themselves** for performance reasons; they have to be initialized manually on the page (`new bootstrap.Tooltip(el)`; in Bootstrap 4, `$('[data-toggle="tooltip"]').tooltip()`).

**Forms** (Bootstrap 5):

```html
<form class="needs-validation" novalidate>
  <div class="mb-3">
    <label for="email" class="form-label">E-posta</label>
    <input type="email" class="form-control" id="email" required>
    <div class="invalid-feedback">Geçerli bir e-posta girin.</div>
  </div>
  <div class="form-check form-switch mb-3">
    <input class="form-check-input" type="checkbox" role="switch" id="news">
    <label class="form-check-label" for="news">Bülten</label>
  </div>
  <button class="btn btn-primary" type="submit">Kaydol</button>
</form>
```

Use `.form-select` for a dropdown list and `.form-check` for a checkbox. Bootstrap doesn't do validation itself; it only provides the look. `novalidate` turns off the browser's bubbles; on submit, if `form.checkValidity()` is false, you stop the submission and add `.was-validated` to the form, or put `.is-invalid` on the fields.

## Differences between Bootstrap 4 and 5

| Topic | Bootstrap 4 | Bootstrap 5 |
| --- | --- | --- |
| JavaScript | Requires jQuery and Popper.js 1 | Vanilla JS, Popper 2 (`@popperjs/core`); no jQuery needed |
| Data attributes | `data-toggle`, `data-target`, `data-dismiss` | `data-bs-toggle`, `data-bs-target`, `data-bs-dismiss` |
| Browsers | IE 10 and 11 supported | IE support dropped |
| Direction names | `ml-*`, `mr-*`, `pl-*`, `pr-*`, `float-left`, `text-right` | `ms-*`, `me-*`, `ps-*`, `pe-*`, `float-start`, `text-end` |
| Breakpoints | xs–xl | xs–xxl (≥ 1400px added) |
| Gutters | Fixed 30px, `.no-gutters` | `g-*`, `gx-*`, `gy-*`; `.g-0` |
| Forms | `.form-group`, `.form-row`, `.form-inline`, `.custom-select`, `.custom-checkbox`, `.custom-switch`, `.custom-file` | Spacing classes (`mb-3`) and the grid, `.form-label`, `.form-select`, `.form-check`, `.form-switch`, `.form-control` for files |
| Input group | `.input-group-prepend` / `-append` wrappers | Buttons and text go directly inside `.input-group` |
| Other names | `.sr-only`, `.close`, `.font-weight-bold`, `.badge-primary`, `.embed-responsive` | `.visually-hidden`, `.btn-close`, `.fw-bold`, `.bg-primary`, `.ratio` |
| Removed | `.jumbotron`, `.media`, `.card-deck`, `.btn-block` | Built with utilities and the grid; `.d-grid` for full-width buttons |
| Generating utilities | Sass loops | **Utility API** (the `$utilities` map) |

The reason for `start/end` naming instead of `left/right` is **RTL** support: in right-to-left languages such as Arabic or Hebrew, the "start" is the right side. Thanks to logical names, Bootstrap 5's RTL build works correctly with the same HTML.

With the Utility API you define your own utility classes the way Bootstrap generates them, with responsive variants if you like. This code goes between the `utilities` and `utilities/api` imports:

```scss
$utilities: map-merge(
  $utilities,
  (
    "cursor": (
      property: cursor,
      class: cursor,
      responsive: true,
      values: auto pointer grab,
    )
  )
);
// Generated classes: .cursor-pointer, .cursor-md-grab ...
```

## Customizing with Sass

Bootstrap's Sass variables are defined with `!default`: if a variable is already defined, Bootstrap doesn't override it. That's why you write your own values **before importing** Bootstrap's variables file. Importing only the parts you need instead of the whole thing makes the CSS smaller.

```scss
// custom.scss
@import "bootstrap/scss/functions";        // 1. functions (for color calculations)

$primary: #6f42c1;                         // 2. variable overrides: BEFORE the import
$border-radius: .5rem;
$enable-shadows: true;

@import "bootstrap/scss/variables";        // 3. required parts
@import "bootstrap/scss/variables-dark";
@import "bootstrap/scss/maps";
@import "bootstrap/scss/mixins";
@import "bootstrap/scss/root";

@import "bootstrap/scss/reboot";           // 4. only the parts you use
@import "bootstrap/scss/type";
@import "bootstrap/scss/containers";
@import "bootstrap/scss/grid";
@import "bootstrap/scss/buttons";
@import "bootstrap/scss/forms";
@import "bootstrap/scss/utilities";

@import "bootstrap/scss/utilities/api";    // 5. generate the utility classes last
```

Changing maps (e.g., adding a new color to `$theme-colors`), on the other hand, is done **after** `variables` is imported and before `maps`. The file names vary by version: `variables-dark` was added in 5.3 and `maps` in 5.2; neither exists in Bootstrap 4. Because Bootstrap's Sass sources use `@import`, recent Dart Sass releases may emit deprecation warnings.

On the JavaScript side, also take only what you need: `import Modal from 'bootstrap/js/dist/modal';` lets the bundler leave out the plugins you don't use.

## CSS variables

Bootstrap 5 defines CSS variables with the `--bs-` prefix on `:root` (`--bs-primary`, `--bs-body-font-family`). Since 5.2, components carry their own variables as well, so you can write a new variant without compiling Sass:

```css
.btn-brand {
  --bs-btn-color: #fff;
  --bs-btn-bg: #6f42c1;
  --bs-btn-border-color: #6f42c1;
  --bs-btn-hover-bg: #59359a;
  --bs-btn-hover-border-color: #59359a;
}
```

Watch out: changing `--bs-primary` at runtime doesn't recolor everything; many components such as `.btn-primary` take their values from Sass at build time. For a permanent theme change, the Sass variable is the right place. The color modes introduced in 5.3 turn on the dark theme with `<html data-bs-theme="dark">`.

## Accessibility notes

- Bootstrap doesn't make things accessible on its own: the right HTML element, labels, and ARIA attributes are your responsibility.
- The modal moves focus inside and returns it to the triggering element when it closes; don't forget `aria-labelledby` and `tabindex="-1"`. More than one open modal at a time isn't supported.
- Give icon-only buttons an `aria-label`. Use `.visually-hidden` for screen-reader-only text and `.visually-hidden-focusable` for a "skip to content" link.
- Some color combinations in the default palette may not meet the WCAG contrast ratio; measure contrast when you customize colors. Don't convey information through color alone.
- Animations respect the `prefers-reduced-motion` preference. To give a disabled element a tooltip, put it inside a focusable wrapper.

## Bootstrap with React

Loading Bootstrap's JavaScript (and jQuery) in a React project means two different owners changing the DOM. The right way is to take only the CSS and leave the behavior to React. **react-bootstrap** rewrites the components in React and depends only on Bootstrap's CSS (version 2.x targets Bootstrap 5, version 1.x targets Bootstrap 4):

```jsx
import { useState } from 'react';
import 'bootstrap/dist/css/bootstrap.min.css';
import { Button, Modal } from 'react-bootstrap';

function ConfirmDelete({ onConfirm }) {
  const [show, setShow] = useState(false);

  return (
    <>
      <Button variant="danger" onClick={() => setShow(true)}>Sil</Button>
      <Modal show={show} onHide={() => setShow(false)}>
        <Modal.Header closeButton>
          <Modal.Title>Emin misiniz?</Modal.Title>
        </Modal.Header>
        <Modal.Body>Bu işlem geri alınamaz.</Modal.Body>
        <Modal.Footer>
          <Button variant="danger" onClick={onConfirm}>Sil</Button>
        </Modal.Footer>
      </Modal>
    </>
  );
}
```

Whether the modal is open is no longer managed with `data-bs-toggle` but with React state (`show`).

## Bootstrap vs. Tailwind

| | Bootstrap | Tailwind CSS |
| --- | --- | --- |
| Approach | Ready-made component classes (`.btn`, `.card`) and utilities | Utility-first; you build the component out of classes |
| Look | Consistent out of the box; every site can end up looking alike | The design is entirely yours |
| JavaScript | Comes with interactive components | None; complemented by libraries such as Headless UI and Radix |
| Customization | Sass variables, CSS variables, the Utility API | Theme configuration |
| Size | Made smaller by importing only the needed parts | Only the classes you use are generated |
| Where it shines | Fast prototypes, admin panels, consistent enterprise UIs | Distinctive design systems, component-based frameworks |

The interview question isn't "which is better" but "which one when": Bootstrap makes sense for an internal tool without a designer, Tailwind for a distinctive product interface.

## Migration checklist from 4 to 5

1. **Confirm browser support:** if IE is required, you can't move to Bootstrap 5.
2. **Update the packages:** `npm uninstall popper.js`, then `npm install bootstrap@5 @popperjs/core`; or use `bootstrap.bundle`, which includes Popper.
3. **Change the data attributes:** `data-toggle`, `data-target`, `data-dismiss`, `data-parent` → `data-bs-*`.
4. **Change the JavaScript calls:** `$('#m').modal('show')` → `new bootstrap.Modal(el).show()`; listen to events with `addEventListener`.
5. **Change the direction names:** `ml/mr/pl/pr` → `ms/me/ps/pe`; `float-*`, `text-*`, `border-*`, `rounded-*`, and `dropdown-menu-right` → `dropdown-menu-end`.
6. **Rewrite the forms:** `.form-group` → `mb-3`, `.form-row` → `row g-*`, `.custom-*` → `.form-select` / `.form-check` / `.form-switch`, `.form-label` on labels.
7. **Check the grid:** `.no-gutters` → `.g-0`; because the gutter width changed, alignments may shift.
8. **Find the removed classes:** `.jumbotron`, `.media`, `.card-deck`, `.btn-block`, `.badge-pill` (→ `.rounded-pill`), `.sr-only`, `.close`.
9. **Compile the Sass:** variable and function names changed (e.g., `theme-color-level()` was removed in favor of `tint-color()` / `shade-color()`); fix the errors and warnings one by one.
10. **Visual and accessibility testing:** compare screenshots at every breakpoint; try the modal, dropdown, and navbar with the keyboard.

## Asked in interviews

- **"What does `col-12 col-md-6` mean?"** Mobile-first: full width below 768px, half width at 768px and above. Unless a larger breakpoint class is given, the md value applies upward.
- **"What changed in Bootstrap 5?"** The jQuery dependency is gone, the `data-bs-*` prefix arrived, IE was dropped, logical `start/end` names came in, xxl and `g-*` gutters were added, forms were simplified, and the Utility API arrived.
- **"Why did `ml-*` become `ms-*`?"** For RTL support: the logical "start" instead of the physical "left".
- **"How do you customize Bootstrap?"** Instead of overriding with `!important`, I define Sass variables before the import and import only the parts I need; for runtime variants I use CSS variables.
- **"Would you use Bootstrap's JS in a React project?"** No; I take the CSS and leave the behavior to React state, through react-bootstrap or my own components.
- **"Bootstrap or Tailwind?"** Bootstrap if you need ready-made components and speed, Tailwind if you need a distinctive design and full control.

## Summary

- Grid: container → row → col, 12 units, mobile-first breakpoints (xs–xl, plus xxl in Bootstrap 5).
- Interactive components work through JavaScript plugins; tooltips and popovers are initialized manually.
- Bootstrap 5: no jQuery, `data-bs-*`, no IE, `start/end` names, `g-*` gutters, new form classes, the Utility API, Popper 2.
- Customization: Sass variables before the import, only the parts you need; CSS variables for runtime.
- In React, react-bootstrap or CSS only instead of Bootstrap's JS.
- Migrate with a checklist and visual testing.
