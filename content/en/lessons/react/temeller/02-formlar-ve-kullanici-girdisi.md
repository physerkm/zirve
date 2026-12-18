---
title: Forms and User Input
summary: Controlled and uncontrolled inputs, submitting a form, React 19 form actions (useActionState, useFormStatus, useOptimistic), client-side validation, and error messages that screen readers understand too.
---

Much of a frontend application is forms: sign-in, sign-up, search, filters, checkout. "What is a controlled component?" comes up in almost every interview, and live coding often asks you to build a small form. In this lesson, we cover React's two models for inputs, the old and the new way to submit a form, validation, and accessibility.

## Controlled and uncontrolled inputs

The value of an `<input>` lives in one of two places:

| | Controlled | Uncontrolled |
| --- | --- | --- |
| Owner of the value | React state | The DOM itself |
| How you write it | `value` + `onChange` | `defaultValue` (`defaultChecked` for checkboxes) |
| Reading the value | From state, at any time | On submit, with `FormData` or a `ref` |
| Render on every keystroke | Yes | No |
| Good fit | Instant validation, formatting, changing one field based on another | Simple forms, large forms with many fields |

```tsx
// Controlled: the value on screen is always the state.
const [email, setEmail] = useState('');
<input value={email} onChange={(event) => setEmail(event.target.value)} />;

// Uncontrolled: the DOM keeps the value; React only provides the initial value.
<input name="email" defaultValue="" />;
```

The rule for a controlled input is simple: **if you pass `value`, you must also pass `onChange`.** An input with only `value` becomes read-only, and React logs a warning.

Two traps come up often in interviews:

- **Switching from uncontrolled to controlled.** If `value` is `undefined` at first and later becomes a string, React says the input changed from uncontrolled to controlled. The initial value should be `useState('')`, not `useState()`.
- **An input's value is always a string.** Even with `type="number"`, `event.target.value` is a string (`"42"`, or `""` when empty). Converting it to a number and handling the empty value is up to you.

## Submitting a form

The classic way is to handle the form's `onSubmit` event:

```tsx
function SearchForm({ onSearch }: { onSearch: (query: string) => void }) {
  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); // Stops the browser from reloading the page.
    const data = new FormData(event.currentTarget);
    onSearch(String(data.get('query') ?? ''));
  }

  return (
    <form onSubmit={handleSubmit}>
      <input name="query" />
      <button type="submit">Search</button>
    </form>
  );
}
```

The input in this example is uncontrolled: the value is read with `FormData` only on submit. That's why the fields' `name` attribute matters.

While a submission is in flight, you have to handle three states: **pending** (the button shouldn't be clicked again), **error** (show the server's message), and **success** (clear the form or redirect the user). You can track these by hand with `useState`. React 19 introduces a model that moves this work into the form itself.

## React 19: form actions

In React 19, the `action` prop of a `<form>` can take a **function**. React intercepts the submission, calls `preventDefault` for you, and passes the form's `FormData` to the function. If the function finishes successfully, React also resets the uncontrolled fields.

**`useActionState`** keeps the result of the submission and its pending state:

```tsx
type State = { error?: string; saved?: boolean };

async function saveProfile(previous: State, formData: FormData): Promise<State> {
  const name = String(formData.get('name') ?? '').trim();
  if (name.length < 2) return { error: 'Name must be at least two characters.' };
  const response = await fetch('/api/profile', { method: 'PUT', body: formData });
  return response.ok ? { saved: true } : { error: 'Could not save; please try again.' };
}

function ProfileForm() {
  const [state, formAction, isPending] = useActionState(saveProfile, {});
  return (
    <form action={formAction}>
      <input name="name" defaultValue="" />
      {state.error && <p role="alert">{state.error}</p>}
      <button disabled={isPending}>{isPending ? 'Saving...' : 'Save'}</button>
    </form>
  );
}
```

The action function receives the **previous state** as its first parameter, and its return value becomes the new state. That's why its signature is `(previous, formData) => next`.

**`useFormStatus`** (from `react-dom`) tells a component **inside** a form whether that form is being submitted. A shared "Submit" button in a design system can then know the pending state without any props:

```tsx
function SubmitButton({ children }: { children: React.ReactNode }) {
  const { pending } = useFormStatus();
  return <button disabled={pending}>{children}</button>;
}
```

Careful: `useFormStatus` only tracks a `<form>` **above** the component that calls it. If it's called in the component that renders the form, it tracks no form at all, and `pending` stays `false`.

**`useOptimistic`** is for updating the screen before the server responds: a like count, a chat message, an item added to a list. While the action runs, the temporary value is shown; when the action finishes, React goes back to the real state. If the server fails, the optimistic value disappears on its own.

```tsx
const [optimisticTodos, addOptimistic] = useOptimistic(todos, (current, text: string) => [
  ...current,
  { id: -1, text, pending: true },
]);
```

## Validation

Validation can happen in three layers, and each has a different role:

| Layer | Example | Purpose |
| --- | --- | --- |
| The browser itself | `required`, `type="email"`, `minLength`, `pattern` | Basic rules without writing JavaScript |
| Client code | Your own function or a Zod schema | Instant, clear feedback |
| The server | Validation in the API | **Security.** The client can be bypassed |

Client-side validation is for the user experience; someone who sends a request straight to the API never runs it. The server always validates again and returns its errors in a shape the form can display.

A good validation function is **pure**: it takes the values and returns an object that maps field names to messages. An empty object means "valid". Such a function is independent of React, easy to test, and can be reused on the server.

When should you validate? Showing errors on every keystroke blames the user before they've finished typing. A common, good pattern is:

1. The first error is shown **when the user leaves the field** (`onBlur`) or **on submit**.
2. Once an error is visible, the field is validated again on every change, and the error disappears as soon as it's fixed.
3. If there are errors on submit, focus moves to the **first invalid field**.

In large forms, React Hook Form and Zod provide this pattern out of the box; the details are in the "State Management and Data Fetching" lesson.

## An accessible form

Showing an error only with a red border shows nothing at all to people who can't tell colors apart or who use a screen reader. An accessible field has four parts:

```tsx
function EmailField({ error }: { error?: string }) {
  const id = useId();
  const errorId = `${id}-error`;
  return (
    <div>
      <label htmlFor={id}>Email</label>
      <input
        id={id}
        name="email"
        type="email"
        autoComplete="email"
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : undefined}
      />
      {error && <p id={errorId}>{error}</p>}
    </div>
  );
}
```

- **`<label htmlFor>`**: gives the field its name. Placeholder text doesn't replace a label; it disappears once you start typing.
- **`aria-invalid`**: announces that the field is invalid.
- **`aria-describedby`**: links the error text to the field. When the screen reader reaches the field, it reads the message too.
- **`useId`**: generates a unique id even if the same component appears more than once on the page; because it gives the same value on the server and the client, it's also safe with server rendering.

With the right `autoComplete`, browsers and password managers can fill the field. Disabling the submit button while the form is invalid, on the other hand, is usually a bad idea: the user can't find out what's missing. Keep the button enabled and show the errors on submit.

## Asked in interviews

- **"What is a controlled component, and when would you choose an uncontrolled one?"** Name the owner of the value: React state for controlled, the DOM for uncontrolled. Fields that need an instant reaction are controlled; simple forms read only on submit are uncontrolled.
- **"Why can't I type in this input?"** Most likely it has `value` but no `onChange`, or `onChange` doesn't update the state.
- **"How do you manage a form's submission state?"** Prevent double submission with `isPending`, and show the error next to the field or with `role="alert"`. In React 19, `useActionState` and `useFormStatus` do this out of the box.
- **"Where do you validate?"** Both on the client (experience) and on the server (security). Validating only on the client is a security hole.
- **"What does an accessible error message look like?"** A label, `aria-invalid`, `aria-describedby`, and focus on the first invalid field on submit.

## Summary

- In a controlled input, the value lives in React state (`value` + `onChange`); in an uncontrolled one, it lives in the DOM (`defaultValue`, `FormData` on submit).
- The initial value shouldn't be `undefined`; an input's value is always a string.
- In React 19, a form's `action` takes a function. `useActionState` gives the result and the pending state, `useFormStatus` gives the pending state to components inside the form, and `useOptimistic` gives a temporary result.
- Keep the validation function pure; the client validates for the experience, the server for security.
- Errors must be understandable beyond color: a label, `aria-invalid`, `aria-describedby`, and focus on the first invalid field.
