---
title: jQuery and Its Modern Equivalents
summary: Why jQuery was born and where you still run into it. Selectors, DOM manipulation, event delegation, AJAX and Deferred, the plugin pattern, performance, XSS, vanilla JS equivalents, and a gradual exit from jQuery.
---

Hardly anyone starts a new project with jQuery today, yet it still shows up often in enterprise job listings. The reason is simple: admin panels that have lived for a decade or more, WordPress themes, ASP.NET MVC pages, and Bootstrap 4-based interfaces were written with jQuery. In an interview, what's expected is that you can read and maintain jQuery code comfortably, know its pitfalls, and remove it safely when needed.

## Why did it appear, and why do you still run into it?

When jQuery came out in 2006, browsers did the same job with different APIs: old Internet Explorer used `attachEvent` instead of `addEventListener` for events and `ActiveXObject` for AJAX; `querySelectorAll` didn't exist yet. jQuery hid all of this behind a single, short API: "write once, run in every browser".

Today browsers are standardized: `querySelector`, `classList`, `closest`, `fetch`, and `addEventListener` are available everywhere. Still, you'll see jQuery in these places:

- Enterprise applications and admin panels that have been developed for years.
- WordPress and similar CMS themes and plugins.
- Bootstrap 4's JavaScript components (modal, dropdown, collapse) and jQuery plugins such as DataTables and Select2.

## `$()` and selectors

`$` (or `jQuery`) is a single function that does different things depending on its argument:

```javascript
const $cart = $('#cart');                    // CSS selector: id
const $items = $('.cart-item');              // class: ALL matching elements
const $emails = $('form input[type=email]'); // any CSS selector works
const $self = $(document.body);              // wraps a DOM element
const $row = $('<li>', { text: 'Yeni' });    // creates a new element
$(() => init());                             // function: runs when the DOM is ready
```

What you need to know:

- The result is always a **jQuery object**: an array-like wrapper around the matched elements. Even with no matches it doesn't throw; operations silently do nothing. Check for existence with `.length`. Vanilla `querySelector`, by contrast, returns `null`, and the next access throws a `TypeError`.
- You reach the underlying DOM element with `$cart[0]` or `$cart.get(0)`.
- Prefixing variables that hold jQuery objects with `$` is a common convention.
- jQuery-specific selectors such as `:visible`, `:eq()`, and `:first` aren't standard CSS; they can't use the browser's native selector engine, and the positional ones were deprecated in jQuery 3.4. Use the `.filter()`, `.eq()`, and `.first()` methods instead.

## When the DOM is ready

```javascript
$(document).ready(function () { /* ... */ });
$(function () { /* ... */ });                 // shorthand for the same thing

document.addEventListener('DOMContentLoaded', () => { /* ... */ });   // vanilla
```

All three run once the HTML has been parsed and the DOM built; they don't wait for images to load (the `load` event does). In jQuery 3, `ready` callbacks always run asynchronously, even if the DOM is already ready. If you load the script with `<script defer>` or `type="module"`, the code already runs after the DOM is parsed and the wrapper isn't needed.

## DOM traversal and manipulation

```javascript
const $card = $(event.target).closest('.card');   // nearest match going up
$card.find('.price').text('120 TL');              // search going down
$card.siblings().removeClass('active');           // siblings
$card.addClass('active').attr('aria-current', 'true');

$('#terms').prop('checked');                       // true / false
$('#terms').attr('checked');                       // the initial value in the HTML, or undefined
$('#qty').val(3);                                  // form value
$('#list').append($('<li>').text('Süt'));          // append at the end
$('.toast').remove();                              // remove from the DOM along with its events
```

Two classic questions:

- **`.attr` vs. `.prop`:** `attr` reads the HTML attribute (the initial value when the page loaded), `prop` reads the DOM property (the current state). Always use `.prop` for `checked`, `selected`, and `disabled`.
- **`.data()`:** reads `data-*` attributes into memory on first access and converts their types (`"42"` → `42`). Writing with `.data('id', 5)` does **not** change the attribute; `data-id` stays at its old value in the DOM.

## Events and event delegation

```javascript
// Direct binding: only to .delete buttons that exist RIGHT NOW
$('.delete').on('click', function () { $(this).closest('li').remove(); });

// Delegation: the listener sits on a persistent parent; buttons added later work too
$('#todo-list').on('click', '.delete', function (event) {
  event.preventDefault();
  $(this).closest('li').remove();      // this: the clicked .delete element
});

// Vanilla equivalent
document.querySelector('#todo-list').addEventListener('click', (event) => {
  const button = event.target.closest('.delete');
  if (!button) return;
  button.closest('li').remove();
});
```

Delegation relies on event **bubbling**: the click propagates upward from the target, and the single listener on the parent checks whether the target matches the selector. The benefits: dynamically added elements work too, and a thousand-row table gets one listener instead of a thousand.

- In a jQuery handler, `return false` does both `preventDefault()` and `stopPropagation()`; in a vanilla `addEventListener` handler it has no effect at all.
- **Namespaced** events such as `.on('click.cart', fn)` let you remove only your own listeners with `.off('.cart')`.
- `.live()` was removed in 1.9; `.bind()` and `.delegate()` were deprecated in 3.0. Use `.on()` in place of all of them.

## AJAX, jqXHR, and Deferred

```javascript
$.ajax({
  url: '/api/orders',
  method: 'POST',
  contentType: 'application/json',            // the default is form-urlencoded
  data: JSON.stringify({ sku: 'A-1', quantity: 2 }),
  dataType: 'json',                           // parse the response as JSON
})
  .done((order) => console.log(order.id))
  .fail((jqXHR, textStatus) => console.error(jqXHR.status, textStatus))
  .always(() => hideSpinner());

$.get('/api/orders', { page: 2 });             // shorthand, converted to a query string
const orders = await $.getJSON('/api/orders'); // jqXHR is a "thenable", so it can be awaited
```

`$.ajax` returns a **jqXHR**. The jqXHR is built on jQuery's **Deferred** object and implements the Promise interface: `.done/.fail/.always` are jQuery-specific, while `.then/.catch` behave like a standard Promise. Since jQuery 3, Deferred is Promises/A+ compliant: `then` callbacks run asynchronously, and an error thrown inside one turns into a rejection. The old jqXHR methods `.success/.error/.complete` were removed in 3.0.

The difference most often missed when moving to `fetch`: jQuery goes to `fail` on a 404 or 500 response, whereas `fetch` rejects only on a network error.

```javascript
const response = await fetch('/api/orders', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ sku: 'A-1', quantity: 2 }),
});
if (!response.ok) throw new Error(`HTTP ${response.status}`);   // check 4xx/5xx manually
const order = await response.json();
```

One more difference: jQuery adds the `X-Requested-With: XMLHttpRequest` header to same-origin requests. Old server-side code that checks this header (e.g., `Request.IsAjaxRequest()` in ASP.NET MVC) behaves differently after the move to `fetch` unless you add the header manually.

## Chaining and writing plugins

Almost every jQuery method returns the same jQuery object, which is why operations can be written one after another. Plugins follow the same rule: `$.fn` is the prototype of all jQuery objects, and a method added there is available on every selection.

```javascript
(function ($) {
  $.fn.highlight = function (options) {
    const settings = $.extend({ color: '#fff3cd', duration: 1500 }, options);

    return this.each(function () {           // return this so chaining isn't broken
      const $el = $(this);
      $el.css('background-color', settings.color);
      setTimeout(() => $el.css('background-color', ''), settings.duration);
    });
  };
})(jQuery);

$('.row.updated').highlight({ duration: 800 }).addClass('seen');
```

The parts of the pattern: an IIFE so that `$` doesn't clash with other libraries, merging defaults with `$.extend`, `this.each` for each element, and returning `this` at the end. A good plugin binds its events with a namespace and offers a `destroy` path.

## Performance

```javascript
// Slow: re-runs the selector on every iteration and writes to the DOM one by one
items.forEach((item) => {
  $('#list').append(`<li>${item.name}</li>`);   // and an XSS hole on top of that
});

// Fast: cache the selector, build the elements in memory, write to the DOM once
const $list = $('#list');
const rows = items.map((item) => $('<li>').text(item.name));
$list.empty().append(rows);
```

- Keep the result of a selection in a variable; don't re-run the same selector inside a loop.
- Narrow the search: `$list.find('li')` is faster than scanning the whole document.
- Write to the DOM in batches. For heavy operations, take the element out with `.detach()`, process it, then put it back.
- Don't interleave reads and writes: reading `.height()` and then writing a style inside a loop forces the browser to recalculate layout on every iteration (layout thrashing).
- Delegation instead of one listener per element when there are many elements; CSS transitions instead of `.animate()`.

## Security: `.html()` and XSS

```javascript
const name = new URLSearchParams(location.search).get('name');

$('#greeting').html(`Merhaba ${name}`);    // DANGEROUS: name = <img src=x onerror=alert(1)>
$('#greeting').text(`Merhaba ${name}`);    // safe: inserted as text

$('<a>', { href: safeUrl, text: label });  // pass attributes and text separately
```

- `.html()`, `.append()`, `.prepend()`, `.before()`, and `.after()` **parse a string as HTML** when given one. For user data, use `.text()` or the object form above.
- `$(userInput)` is dangerous too: if the string starts with `<`, it's interpreted as HTML rather than a selector.
- Block the `javascript:` scheme in URLs that go into attributes such as `href`.
- Keep jQuery up to date: 3.4.0 closed a prototype pollution hole via `$.extend(true, ...)`, and 3.5.0 closed XSS holes caused by HTML handling. Old versions are among the first dependencies flagged by security scans.

## Vanilla JS equivalents

| Task | jQuery | Vanilla JS |
| --- | --- | --- |
| Select one element | `$('#cart')` | `document.querySelector('#cart')` |
| Select many elements | `$('.item')` | `document.querySelectorAll('.item')` |
| Classes | `.addClass('a')`, `.toggleClass('a')` | `el.classList.add('a')`, `el.classList.toggle('a')` |
| Attribute | `.attr('href')` | `el.getAttribute('href')` |
| Text / HTML | `.text(v)`, `.html(v)` | `el.textContent = v`, `el.innerHTML = v` |
| Style | `.css('color', 'red')` | `el.style.color = 'red'` |
| Insert / remove | `.append(child)`, `.remove()` | `el.append(child)`, `el.remove()` |
| Nearest ancestor | `.closest('.card')` | `el.closest('.card')` |
| Data | `.data('id')` | `el.dataset.id` |
| Hide | `.hide()` | `el.hidden = true` |
| Event | `.on('click', fn)` | `el.addEventListener('click', fn)` |
| AJAX | `$.getJSON(url)` | `fetch(url).then((r) => r.json())` |
| DOM ready | `$(fn)` | `DOMContentLoaded` or `<script defer>` |

The most important conceptual difference is **implicit iteration**: jQuery methods apply to every element in the selection, while vanilla APIs work on a single element.

```javascript
$('.item').addClass('active');
document.querySelectorAll('.item').forEach((el) => el.classList.add('active'));
```

## A strategy for leaving jQuery

Instead of "let's rewrite everything", move gradually:

1. **Take inventory:** on which pages, and with which plugins (DataTables, Select2, Bootstrap 4 JS), is jQuery used?
2. **Stop new usage:** write new code in vanilla JS or the framework you use; block new jQuery calls with a lint rule such as `eslint-plugin-no-jquery`.
3. **Upgrade first:** the jQuery Migrate plugin shows deprecated APIs as console warnings. Moving to the current 3.x release closes security holes.
4. **Replace module by module:** selectors, classes, and events are easy; when moving from `$.ajax` to `fetch`, watch out for the HTTP error difference and the headers.
5. **Replace the plugins:** switch to jQuery-free alternatives; the Bootstrap 4 → 5 migration removes the jQuery dependency on its own.
6. **Remove and measure:** once the last usage is gone, delete the script tag and the package, and measure the drop in bundle size.

## Using it alongside React

The same DOM tree can't have two owners. React updates the DOM according to its own virtual DOM and knows nothing about the changes jQuery makes. The consequences: elements added by jQuery are wiped out on the next render, or React tries to remove a node it doesn't know about and throws; state lives in two places and drifts out of sync; jQuery listeners leak when the component unmounts.

If it's unavoidable (e.g., a jQuery plugin you can't replace), confine the plugin to a component: React renders nothing inside that element, the plugin is set up in `useEffect` and destroyed in the cleanup function.

```jsx
function LegacyDatePicker({ onSelect }) {
  const inputRef = useRef(null);
  const onSelectRef = useRef(onSelect);

  useEffect(() => {
    onSelectRef.current = onSelect;           // keep the latest callback
  });

  useEffect(() => {
    const $input = $(inputRef.current);
    $input.datepicker({ onSelect: (date) => onSelectRef.current(date) });
    return () => $input.datepicker('destroy');   // destroy the plugin when the component unmounts
  }, []);

  return <input ref={inputRef} type="text" />;
}
```

This is a migration bridge, not a permanent architecture.

## Asked in interviews

- **"Why don't clicks work on elements added later?"** The element didn't exist when the listener was bound. I bind to a persistent parent with delegation: `.on('click', '.child', fn)`.
- **"`.attr('checked')` vs. `.prop('checked')`?"** One returns the initial HTML value, the other the current state. Use `.prop` for state.
- **"`.html()` or `.text()`, and why?"** `.text()` for user data; `.html()` parses the input as HTML and opens the door to XSS.
- **"How does jqXHR relate to Promise?"** jqXHR is built on Deferred and implements the Promise interface; it chains with `then` and can be awaited. It has been Promises/A+ compliant since jQuery 3.
- **"What do you watch out for when replacing `$.ajax` with `fetch`?"** `fetch` doesn't reject on 4xx/5xx, so `response.ok` must be checked; the JSON body and `Content-Type` must be set manually; the `X-Requested-With` header isn't added.
- **"Would you use jQuery today?"** There's no need in a new project; browser APIs are enough. In an existing project I maintain it, keep it up to date, and phase it out gradually.

## Summary

- jQuery was born to hide browser differences; today it lives on in old codebases and jQuery plugins.
- `$()` always returns a jQuery object; with no matches it silently does nothing.
- Event delegation for dynamic elements: `.on('click', '.child', fn)`.
- jqXHR implements the Promise interface; `fetch` doesn't reject on HTTP errors.
- `.text()` for user data; cache selectors and write to the DOM in batches.
- The exit should be gradual; if you must combine it with React, confine jQuery to a single component.
