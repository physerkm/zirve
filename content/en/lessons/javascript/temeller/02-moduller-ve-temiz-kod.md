---
title: Modules and Clean Code
summary: How ES modules differ from CommonJS, circular dependencies, drawing module boundaries, writing reusable and readable code, code smells and refactoring, standards with ESLint and Prettier, and contracts with JSDoc or TypeScript.
---

The phrase "modular, reusable, readable code" in job postings is tested in two ways in interviews: questions about how the module system works, and "refactor this code" exercises. This lesson covers both.

## ES modules

Every file is a module. A module has **its own scope**: variables defined at the top level don't become globals, and only what is `export`ed is visible from outside. Modules always run in **strict mode**, `this` is `undefined` at the top level, and a module is evaluated **once** no matter how many times it's imported (later imports get the same instance).

```javascript
// math.js
export const PI = 3.14159;
export function area(r) { return PI * r * r; }
export default function format(n) { return n.toFixed(2); }

// app.js
import format, { area, PI as pi } from './math.js';  // default + named, renaming
import * as math from './math.js';                    // namespace object: math.area, math.default
```

**Named or default?** A named export has a fixed name: the editor can auto-import it, rename tools find every usage, and a misspelled name fails when the module loads. A default export can be imported under a different name in every file, and that inconsistency grows. Many teams use only named exports and leave default exports to the places a framework requires them (e.g. page components, `React.lazy`).

Imported names are not copies of values; they are **live, read-only bindings**:

```javascript
// counter.js
export let count = 0;
export function increment() { count++; }

// main.js
import { count, increment } from './counter.js';
increment();
console.log(count);   // 1: the binding is live and shows the current value
count = 5;            // TypeError: Assignment to constant variable.
```

### Dynamic import

`import()` is called like a function and returns a **Promise** that loads the module. When bundlers (Vite, webpack) see it, they split the module into a separate chunk; the code is downloaded only when needed.

```javascript
button.addEventListener('click', async () => {
  const { renderChart } = await import('./chart.js');  // downloaded on the first click
  renderChart(data);
});
```

### How it differs from CommonJS

| | ES modules (ESM) | CommonJS (CJS) |
| --- | --- | --- |
| Syntax | `import` / `export` | `require()` / `module.exports` |
| Resolution | **Static**: dependencies are known before the code runs | Dynamic: `require` is an ordinary function call |
| Imported value | Live, read-only binding | The `module.exports` object; a value taken by destructuring is a copy |
| Tree shaking | Possible (unused exports are dropped) | Hard in practice |
| Top-level `await` | Yes | No |
| In Node.js | `.mjs` or `"type": "module"` in `package.json` | `.cjs` or the default |

If we write the `counter` example above with CommonJS and say `const { count, increment } = require('./counter.cjs')`, `count` still reads `0` after `increment()`: destructuring copied the value at that moment. Use ESM in new code. Current Node.js versions (22.12 and later) can also load an ES module without top-level `await` through `require`.

### Circular dependencies

If `a.js` imports `b.js` and `b.js` imports `a.js`, there's a cycle. ESM resolves the cycle, but one of the modules runs before the other has been evaluated:

```javascript
// a.js (entry point)
import { b } from './b.js';
export const a = 'A';

// b.js: evaluated before a.js
import { a } from './a.js';
console.log(a);   // ReferenceError: Cannot access 'a' before initialization
```

`a` is still in the temporal dead zone ([Scope, Closures, and this](/tracks/javascript/kapsam-closure-ve-this)). In CommonJS the same situation doesn't throw; it silently reads `undefined` from a half-filled `exports` object. The fix is to break the cycle: move the part both modules share into a third module, or make the dependency point in one direction only. A cycle is usually a sign that the module boundaries were drawn in the wrong place.

## Modular design

- **Single responsibility:** a module should have one reason to change. A file called `utils.js` that collects everything is the opposite.
- **High cohesion, low coupling:** code that changes together lives together (cohesion); modules don't know each other's internal details (coupling).
- **Small public surface:** export only what the outside needs. Everything not exported is private to the module; module scope is encapsulation itself.
- **Take dependencies from outside:** a module shouldn't construct the services it uses itself; it should receive them as parameters.

```javascript
// Before: locked to the HTTP client and the system clock, hard to test
import { http } from './http.js';
export function placeOrder(order) {
  return http.post('/orders', { ...order, createdAt: new Date().toISOString() });
}

// After: dependencies are passed in from outside
export function createOrderService({ http, now = () => new Date() }) {
  return {
    placeOrder: (order) => http.post('/orders', { ...order, createdAt: now().toISOString() }),
  };
}
// In a test: createOrderService({ http: fakeHttp, now: () => new Date('2026-01-01') })
```

These are the JavaScript counterparts of single responsibility (S) and dependency inversion (D) from the [SOLID Principles](/tracks/cs-temelleri/solid-ilkeleri) lesson. In JavaScript the **shape** of an object is enough in place of an interface: `fakeHttp` can be any object with a `post` method; no class hierarchy is needed.

## Reusable code

A **pure function** always returns the same output for the same input and changes nothing outside itself (it has no side effects). It's the easiest code to test, cache, and reuse.

**Higher-order functions** take or return functions; they let you combine small functions through **composition**:

```javascript
const pipe = (...fns) => (x) => fns.reduce((acc, fn) => fn(acc), x);

const slugify = pipe(
  (s) => s.trim(),
  (s) => s.toLowerCase(),
  (s) => s.replace(/\s+/g, '-'),
);

console.log(slugify('  Hello Big World  '));   // "hello-big-world"
```

**Configuration objects:** in the call `createUser('Ada', true, false, 3)` you can't read what `true` means, and the parameter order becomes a contract. Take options as a named object with default values: the definition `function createUser(name, { isAdmin = false, maxSessions = 3 } = {})` is called as `createUser('Ada', { isAdmin: true })`; it reads well, order doesn't matter, and adding a new option doesn't break existing calls.

### The limit of DRY

DRY (don't repeat yourself) is about repeated **knowledge**: if the same business rule is written in two places, one gets updated and the other is forgotten. Merging two pieces of code that merely look alike today, on the other hand, produces the **wrong abstraction** once they need to change in different directions: the shared function takes one more boolean parameter for every new case, and nobody dares to touch it. In Sandi Metz's words: "Duplication is far cheaper than the wrong abstraction." A practical rule: abstract when you see the third repetition; when you notice a wrong abstraction, don't hesitate to copy the code back out and split it.

## Readability

- **Meaningful names:** `elapsedDays` instead of `d`; `is`, `has`, `can` prefixes for booleans; verbs for functions (`fetchOrders`, `isExpired`).
- **Small functions:** one job, one level of abstraction. The urge to write an explanatory comment above a block shows that the block wants to be a named function.
- **Early return:** eliminate invalid cases at the start; don't let the main path sink to the bottom of nested `if`s.
- **No magic numbers:** values like `0.9` and `500` should be named constants.
- **Limit side effects:** do the computation in pure functions; gather effects such as network, DOM, and storage at the edges.
- **Immutability:** don't modify the input; return a new value. Some array methods modify the array **in place**:

```javascript
const scores = [3, 1, 2];
const sorted = scores.toSorted((a, b) => a - b);   // ES2023: returns a new array
console.log(sorted, scores);                        // [1, 2, 3] [3, 1, 2]

scores.sort((a, b) => a - b);                       // sorts in place
console.log(scores);                                // [1, 2, 3]
```

`sort`, `reverse`, and `splice` modify the array; `toSorted`, `toReversed`, `toSpliced`, and `with` don't. For objects, spreading (`{ ...user, name }`) produces a shallow copy, and `structuredClone` produces a deep copy.

## Code smells and refactoring

A code smell isn't a definite bug; it's a symptom of a deeper design problem.

| Smell | Typical fix |
| --- | --- |
| Long function | Extract the parts into named functions |
| Long parameter list, boolean flag | A configuration object or two separate functions |
| Deeply nested conditions | Early return, extract the condition into a function |
| Repeated business rule | Gather it in a single place |
| A module that knows everything (`utils.js`, `helpers.js`) | Split it by responsibility |
| Dead code, commented-out code | Delete it (Git keeps the history) |

Refactoring **doesn't change behavior**; that's why you write a test first and then proceed in small steps. Before:

```javascript
function calc(o, t) {
  let r = 0;
  if (o) {
    if (o.items.length > 0) {
      for (let i = 0; i < o.items.length; i++) r += o.items[i].price * o.items[i].quantity;
      if (t === 1) r = r * 0.9;
      if (r < 500) r += 39.9;
    }
  }
  return r;
}
```

After: meaningful names, constants, early return, a named option instead of a flag, and a pure helper.

```javascript
const MEMBER_DISCOUNT = 0.1;
const FREE_SHIPPING_THRESHOLD = 500;
const SHIPPING_FEE = 39.9;

const subtotal = (items) => items.reduce((sum, item) => sum + item.price * item.quantity, 0);

function orderTotal(order, { isMember = false } = {}) {
  if (!order?.items.length) return 0;
  const total = subtotal(order.items) * (isMember ? 1 - MEMBER_DISCOUNT : 1);
  return total < FREE_SHIPPING_THRESHOLD ? total + SHIPPING_FEE : total;
}

console.log(orderTotal({ items: [{ price: 100, quantity: 3 }] }, { isMember: true }));   // 309.9
```

In a real application money isn't stored as a floating-point number but as an integer in the smallest unit (cents); saying so in an interview earns you points.

## Tools for code standards

- **ESLint:** static analysis. It catches unused variables, uses of `==`, and unawaited Promises (with typescript-eslint's type-aware rules). Since ESLint 9 the configuration is a single `eslint.config.js` file (flat config).
- **Prettier:** formatting only. It ends the debate: the tool decides indentation and quotes. `eslint-config-prettier` is added so that it doesn't clash with ESLint's formatting rules.
- **EditorConfig:** an `.editorconfig` file; it aligns indentation, line endings, and character encoding across different editors.
- **Automation:** run `eslint .` and `prettier --check .` before each commit with `lint-staged` and `husky`, and on every PR in CI. A rule isn't a rule until a machine enforces it.

```javascript
// eslint.config.js
import js from '@eslint/js';
import { defineConfig } from 'eslint/config';
import tseslint from 'typescript-eslint';
import prettier from 'eslint-config-prettier/flat';

export default defineConfig(
  js.configs.recommended,
  tseslint.configs.recommended,
  { rules: { eqeqeq: 'error', 'no-console': 'warn' } },
  prettier,                          // turns off formatting rules; must come last
);
```

## Contracts: JSDoc or TypeScript

The functions a module exposes are a contract: what they take, what they return, when they throw. In a JavaScript project you can write it with JSDoc and add `// @ts-check` at the top of the file to run the TypeScript checker in your editor:

```javascript
// @ts-check

/**
 * Calculates the cart subtotal.
 * @param {{ price: number, quantity: number }[]} items
 * @returns {number}
 */
export const subtotal = (items) => items.reduce((sum, item) => sum + item.price * item.quantity, 0);
```

In TypeScript the same contract is part of the language and is checked as a compile error: `export function subtotal(items: { price: number; quantity: number }[]): number`. TypeScript is preferred in new projects; the details are in the [TypeScript Type System](/tracks/typescript/tip-sistemi) lesson.

## Asked in interviews

- **"How do ES modules differ from CommonJS?"** Static versus dynamic resolution, live bindings versus value copies, tree shaking, top-level `await`. In one sentence: ESM was designed so that tools can analyze code without running it.
- **"What does clean code mean to you?"** Concrete practices instead of an abstract definition: names that let the reader understand the intent, small and pure functions, early returns, standards enforced by machines, and code protected by tests.
- **"Refactor this function."** First ask for, or write, a test that pins down the behavior. Then names, constants, early return, function extraction. Say what each step makes easier.
- **"When do you abstract?"** Immediately for repeated knowledge; at the third repetition when it's only a visual similarity. Explain the cost of the wrong abstraction.

## Summary

- Every file is a module with its own scope, running in strict mode and evaluated once. Imported names are live and read-only.
- ESM is static: tree shaking and top-level `await` depend on it. Dynamic `import()` enables code splitting.
- A circular dependency can cause a temporal dead zone error in ESM; move the shared part into a separate module.
- Single responsibility, high cohesion, low coupling, small public surface, dependencies passed in from outside.
- Pure functions, composition, and configuration objects make reuse easier; the wrong abstraction is more expensive than duplication.
- Let machines enforce standards with ESLint, Prettier, and EditorConfig; write the contract with JSDoc or TypeScript.
