---
title: Type Safety at the System Boundary
summary: Why types don't exist at runtime, the boundaries where data enters an application, type guards (value is T), assertion functions (asserts), the "parse, don't validate" principle, deriving types from schemas with Zod, and handling the unknown error in catch safely.
---

TypeScript proves that your code is consistent **within itself**. But most of an application's data comes from outside: API responses, forms, `localStorage`, URLs, environment variables. The compiler can't know what that data is. In an interview, "You use TypeScript, so what happens if the API sends the wrong data?" probes exactly this gap. In this lesson, we look at how to make the boundary where data enters your application safe.

## Types don't exist at runtime

When TypeScript is compiled, all types are erased; what runs in the browser is plain JavaScript. That's why this code compiles but guarantees nothing:

```typescript
interface User {
  id: number;
  name: string;
  address: { city: string };
}

const response = await fetch('/api/users/1');
const user = (await response.json()) as User; // json() returns any; "as" is only a claim
console.log(user.address.city); // If the server doesn't send address: TypeError
```

`as User` is a **type assertion**: it means "trust me, this is a User". The compiler doesn't check the claim, and no code is generated for it at runtime. When the server renames a field, sends it as `null` or returns an error page, the error shows up not where the data arrived but much later, on an unrelated line.

## Where is the boundary?

The inside of the application is protected by types; the risk is at the points where data **comes in**:

| Boundary | Why it can't be trusted |
| --- | --- |
| API responses (`fetch`, WebSocket) | The server can change, return errors, or lag behind on an old version |
| `JSON.parse` | Returns `any`; the content can be anything |
| `localStorage`, cookies | Data written by an old version or edited by the user |
| URLs and query parameters | The user can type them by hand |
| Form data (`FormData`) | The values are always strings |
| Environment variables | They can be missing or misspelled |
| The `catch` block | What's thrown doesn't have to be an `Error` |

The principle is simple: **validate data once at the boundary, and trust the types inside.** If validation spreads inside, every function repeats the same suspicion; if it never happens, the types lie.

## Type guards

A value coming from the boundary should be typed `unknown`, not `any`: you can't do anything with `unknown` until you narrow it. The tool for that is a **type guard**, a function whose return type is `value is T`:

```typescript
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isUser(value: unknown): value is User {
  return (
    isRecord(value) &&
    typeof value.id === 'number' &&
    typeof value.name === 'string' &&
    isRecord(value.address) &&
    typeof value.address.city === 'string'
  );
}

const data: unknown = await response.json();
if (!isUser(data)) throw new Error('Unexpected response shape');
data.address.city; // Here, data: User
```

`value is User` tells the compiler "if this function returns `true`, the value is a `User`". Careful: the compiler **doesn't check** that the function body keeps that promise. A wrongly written type guard is as dangerous as `as`. That's why type guards are kept small and tested.

`Array.prototype.filter` also accepts a type guard: `items.filter((item): item is Product => item !== null)` makes the result `Product[]`. Since TypeScript 5.5, this return type is inferred automatically in simple cases.

## Assertion functions: asserts

Sometimes you want to say "stop if not" instead of writing an `if`. A function whose return type is `asserts value is T` says that if it returns normally, the value is a `T`, and otherwise it throws; on the lines after the call, the value is narrowed:

```typescript
function assertIsUser(value: unknown): asserts value is User {
  if (!isUser(value)) throw new Error('Unexpected response shape');
}

const data: unknown = await response.json();
assertIsUser(data);
data.name; // Here, data: User
```

A common mistake is not using the type guard's result: `isUser(data);` on a line of its own narrows nothing, because the `boolean` result wasn't used in a condition. Narrowing happens either with `if (isUser(data))` or with a function that has an `asserts` signature.

If you want to use an arrow function as an assertion, you have to write the variable's type explicitly (`const assertUser: (v: unknown) => asserts v is User = ...`); otherwise the compiler rejects the call.

## Parse, don't validate

The "parse, don't validate" principle says: a validation function shouldn't return a `boolean` and leave the data as it is; it should **turn the data into a more precise type** and return that. That way, "has this been validated?" is carried in the type itself:

```typescript
type Email = string & { readonly __brand: 'Email' };

function parseEmail(input: string): Email | null {
  const value = input.trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) ? (value as Email) : null;
}

function sendWelcome(to: Email) { /* ... */ } // An unvalidated string can't get in here.
```

Parsing also **normalizes**: it trims spaces, lowercases letters, turns `"42"` into `42`, and gives missing optional fields their default values. The code inside no longer has to know about these details. Branded types are covered in detail in the "Advanced Types" lesson.

## Schemas with Zod

A hand-written type guard has two problems: it takes a long time to write, and over time it drifts apart from the `interface`. Someone adds a field to one and forgets the other. Schema libraries such as **Zod** turn this around: you write the schema once and **derive the type from the schema**:

```typescript
import { z } from 'zod';

const UserSchema = z.object({
  id: z.number().int().positive(),
  name: z.string().min(1),
  email: z.email(),
  role: z.enum(['admin', 'editor', 'viewer']).default('viewer'),
  address: z.object({ city: z.string() }).optional(),
});

type User = z.infer<typeof UserSchema>; // The type comes from the schema; they can't drift apart.

const result = UserSchema.safeParse(await response.json());
if (!result.success) {
  console.error(result.error.issues); // Which field is invalid, and why
  throw new Error('Unexpected response shape');
}
const user = result.data; // user: User, with defaults applied
```

`parse` throws on invalid data, while `safeParse` returns the result as an object. Where values arrive as strings, as with form data, `z.coerce.number()` converts the value to a number. The same schema can be used both in the browser and on a Node.js server. Valibot and ArkType are other implementations of the same idea; people who want a smaller bundle choose them.

## Errors are a type too

With `strict` on, the variable in a `catch` block is typed `unknown` (`useUnknownInCatchVariables`), because in JavaScript anything can be thrown: `throw 'failed'`, `throw { code: 42 }`, `throw null`. You have to narrow it before writing `error.message`:

```typescript
try {
  await save();
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  showToast(message);
}
```

For expected errors (a validation error, not found, unauthorized), returning the result as a **discriminated union** instead of throwing is also a common choice. That way the error is visible in the signature, and the caller can't reach the value without handling it:

```typescript
type Result<T, E = string> = { ok: true; value: T } | { ok: false; error: E };

function parseAge(input: string): Result<number> {
  const age = Number(input);
  return Number.isInteger(age) && age >= 0 ? { ok: true, value: age } : { ok: false, error: 'Invalid age' };
}
```

Throwing is kept for unexpected situations: programmer errors, a dropped network connection, broken configuration.

## Asked in interviews

- **"Does TypeScript check types at runtime?"** No; types are erased at compile time. Data coming from outside has to be validated separately at the boundary.
- **"What's the difference between `as` and a type guard?"** `as` is a claim that generates no code. A type guard really checks at runtime, but whether its body is correct is still your responsibility.
- **"How do you validate API responses?"** I take them as `unknown` and parse them with a schema (such as Zod), and I derive the type from the schema. Validation happens once, in the data layer.
- **"Why can't I write `error.message` inside `catch (error)`?"** The variable is `unknown`; you have to narrow it with `instanceof Error`.
- **"What's the difference between `any` and `unknown`?"** `any` turns checking off; `unknown` accepts anything but can't be used until it's narrowed. At the boundary, the right type is `unknown`.

## Summary

- Types don't exist at runtime; `as` checks nothing.
- Data is validated once at the boundary: APIs, `JSON.parse`, storage, URLs, forms, environment variables and `catch`.
- The value at the boundary is taken as `unknown`; `value is T` type guards and `asserts value is T` assertion functions narrow it.
- Parsing turns data into a more precise type and normalizes it; the fact that it was validated is carried in the type.
- With schemas such as Zod, the type is derived from the schema (`z.infer`), so the two can't drift apart.
- The `catch` variable is `unknown`; expected errors can be returned as a discriminated union such as `Result`.
