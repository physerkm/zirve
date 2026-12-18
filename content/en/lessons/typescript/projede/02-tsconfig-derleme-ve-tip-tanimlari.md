---
title: "TypeScript in a Project: tsconfig, Builds and Type Declarations"
summary: Why type checking and emitting JavaScript are separate jobs, the strict family and the important options outside it, module settings and import type, union types instead of enums, .d.ts files and @types packages, and extending existing types.
---

The tooling around the type system comes up in interviews as often as the type system itself: "Why does the app run in a Vite project when there are type errors?", "What does `strict` turn on?", "Do you use `enum`?", "How do you use a library that has no types?". These questions reveal whether you've used TypeScript in a real project. In this lesson, we cover the build pipeline, the important `tsconfig.json` options, and type declarations.

## Type checking and building are separate jobs

`tsc` does two jobs: it **checks** the code and **emits** JavaScript. Modern tools separate the two:

| Tool | What it does | Does it check types |
| --- | --- | --- |
| `tsc` | Checks and (if asked) emits JavaScript | Yes |
| Vite, esbuild, SWC, Babel | Strips types and emits JavaScript | **No** |
| Node.js (type stripping) | Runs a `.ts` file directly by stripping its types | **No** |

esbuild and SWC translate each file on its own, very fast; the price is that they never look at the types. That's why, while developing with Vite, code with type errors keeps running in the browser. Type checking is a separate step and must be mandatory in CI:

```json
{
  "scripts": {
    "dev": "vite",
    "typecheck": "tsc --noEmit",
    "build": "tsc --noEmit && vite build"
  }
}
```

In projects that use project references, this step is `tsc -b`. Zirve's own frontend also runs `tsc -b` before building.

Tools that translate files one at a time can't handle syntax that can't be understood without looking at other files. `isolatedModules: true` reports those cases as errors; the Vite templates already turn it on.

Current Node.js versions (23.6 and later; 22.18 and later in the 22 line) can run `.ts` files directly by stripping their types. This only works with **erasable** syntax: `enum`, a `namespace` that contains values, and parameter properties in a class constructor (`constructor(private name: string)`) aren't supported because they generate JavaScript code. The `erasableSyntaxOnly` option in TypeScript 5.8 reports that syntax as an error.

## Important tsconfig options

`"strict": true` isn't one option but a family. The main options it turns on:

| Option | What it catches |
| --- | --- |
| `strictNullChecks` | Using a value that may be `null`/`undefined` without checking |
| `noImplicitAny` | A parameter whose type can't be inferred silently becoming `any` |
| `strictFunctionTypes` | Unsafe assignments in function parameters |
| `strictPropertyInitialization` | Class fields that aren't given a value in the constructor |
| `useUnknownInCatchVariables` | The `catch (error)` variable being `unknown` instead of `any` |

There are also options that `strict` **doesn't** turn on but that come up in interviews:

| Option | What it does |
| --- | --- |
| `noUncheckedIndexedAccess` | Makes `items[0]` and `record[key]` return `T \| undefined`; empty-array and missing-key bugs are caught at compile time |
| `exactOptionalPropertyTypes` | Forbids writing `undefined` explicitly into a `name?: string` field; "missing" and "undefined" are kept apart |
| `noImplicitOverride` | Requires `override` on a method that overrides one in the base class |
| `noFallthroughCasesInSwitch` | Catches `case`s with a forgotten `break` |

`noUncheckedIndexedAccess` is the most valuable one, because even with `strict` on, this code compiles and crashes on an empty array:

```typescript
function firstName(users: User[]) {
  return users[0].name; // strict: compiles. noUncheckedIndexedAccess: users[0] may be undefined.
}
```

`skipLibCheck: true` skips checking the `.d.ts` files inside `node_modules`. It speeds up the build noticeably and prevents type conflicts between libraries from breaking your build; it's on in almost every project.

## Module settings

Two settings often get mixed up:

- **`target`**: Which version the emitted JavaScript is in (such as `ES2022`). `lib`, on the other hand, says which built-in types are known (`DOM`, `ES2023`).
- **`module`** and **`moduleResolution`**: How `import` lines are written and how they're resolved. For applications that use a bundler (Vite, webpack), `"moduleResolution": "bundler"` is the right choice; for code that runs directly in Node.js, `"module": "nodenext"` is.

Marking imports that are used only as types with `import type` tells the compiler "don't look for this at runtime":

```typescript
import type { User } from './types';
import { fetchUser, type FetchOptions } from './api';
```

`verbatimModuleSyntax: true` makes this distinction mandatory: every import without `import type` stays in the output, and every import with `import type` is removed. Because the rule is simple and predictable, it also works without problems with tools that translate files one at a time.

## enum or union?

`enum` is one of the few TypeScript features that generates JavaScript code, and it has a few traps:

```typescript
enum Status { Draft, Published, Archived }

Status.Published;      // 1: a meaningless number in the database and in JSON
Status[1];             // 'Published': numeric enums also generate a reverse mapping
Object.values(Status); // ['Draft', 'Published', 'Archived', 0, 1, 2]: six items
```

The modern choice is an `as const` object and a union type derived from it:

```typescript
const Status = {
  Draft: 'draft',
  Published: 'published',
  Archived: 'archived',
} as const;

type Status = (typeof Status)[keyof typeof Status]; // 'draft' | 'published' | 'archived'

Status.Published;      // 'published': readable and meaningful in JSON
Object.values(Status); // ['draft', 'published', 'archived']
```

This form is erasable syntax, generates no extra code, keeps the values readable, and can be used under the same name both as a value and as a type. If you only need the type, `type Status = 'draft' | 'published' | 'archived'` is enough. `const enum` is even more problematic: tools that translate files one at a time can't handle it.

## Type declarations: .d.ts and @types

A `.d.ts` file contains only types, no code. For a library written in JavaScript to be usable in TypeScript, its types are provided in these files. There are three cases:

| Case | Example | What to do |
| --- | --- | --- |
| The library ships its own types | `zod`, `@tanstack/react-query` | Nothing; the `types` field in `package.json` is enough |
| The types were written by the community | `lodash` → `@types/lodash` | Install the `@types/...` package as a dev dependency (DefinitelyTyped) |
| There are no types at all | An old, small package | You declare the module yourself in your own `.d.ts` file |

For a package without types, this is the shortest path, but it makes the package entirely `any`:

```typescript
// src/types/legacy-chart.d.ts
declare module 'legacy-chart';
```

Better is to write types only for the part you use:

```typescript
declare module 'legacy-chart' {
  export function draw(element: HTMLElement, data: number[]): void;
}
```

## Extending existing types

In TypeScript, `interface` declarations with the same name **merge** (declaration merging). That's how you add a field to someone else's type:

```typescript
// src/types/global.d.ts
export {}; // Makes the file a module.

declare global {
  interface Window {
    analytics: { track(event: string, data?: Record<string, unknown>): void };
  }
}
```

Writing `interface Window { ... }` inside a module file doesn't work: it declares a **new** `Window` type that belongs to the module and doesn't merge with the global one. Adding to a global type is done inside `declare global`.

The same technique applies to a library's types (module augmentation). For example, in Express, the user that authentication middleware attaches to the request is declared like this:

```typescript
declare module 'express-serve-static-core' {
  interface Request {
    user?: { id: string; roles: string[] };
  }
}
```

Getting around it with `(window as any).analytics` or `// @ts-ignore` silences the type once; the same problem comes back at every place it's used, and typos aren't caught.

## Asked in interviews

- **"Why does the app run in a Vite project when there are type errors?"** Vite (esbuild) only strips types; it doesn't check them. Type checking is a separate step with `tsc --noEmit` and must be mandatory in CI.
- **"What does `strict` turn on, and which options do you add?"** `strictNullChecks`, `noImplicitAny` and the rest of the family. In addition, `noUncheckedIndexedAccess`; and `exactOptionalPropertyTypes` if the codebase allows it.
- **"Do you use `enum`?"** Usually not: an `as const` object and a union type generate no code, carry readable values, and work without problems with type-stripping tools.
- **"How do you use a library that has no types?"** First I look for an `@types` package; if there isn't one, I declare only the part I use with `declare module` in my own `.d.ts` file.
- **"How do you type a custom field on `window`?"** With `declare global { interface Window { ... } }` in a `.d.ts` file, not with `as any`.

## Summary

- Type checking and emitting JavaScript are separate jobs; Vite, esbuild and Node.js strip types but don't check them. `tsc --noEmit` must be mandatory in CI.
- `strict` is a family; `noUncheckedIndexedAccess` is the most valuable option outside it.
- `"moduleResolution": "bundler"` in bundled applications; imports that are only types use `import type`.
- An `as const` object and a union type derived from it instead of `enum`.
- Types come from the library, from an `@types` package, or from your own `.d.ts` file.
- Existing types are extended through `interface` merging: `declare global` for globals, `declare module` for libraries.
