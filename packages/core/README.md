# `@inquirer/core`

The `@inquirer/core` package is the library enabling the creation of Inquirer prompts.

It aims to implements a lightweight API similar to React hooks - but without JSX.

# Installation

<table>
<tr>
  <th>yarn</th>
  <th>pnpm</th>
</tr>
<tr>
<td>

```sh
yarn add @inquirer/core
```

</td>
<td>

```sh
pnpm add @inquirer/core
```

</td>
</tr>
<tr>
  <th>bun</th>
  <th>deno</th>
</tr>
<tr>
<td>

```sh
bun add @inquirer/core
```

</td>
<td>

```sh
deno add npm:@inquirer/core
```

</td>
</tr>
<tr>
<th colSpan="2">npm</th>
</tr>
<tr>
<td colSpan="2">

```sh
npm install @inquirer/core
```

</td>
</tr>
</table>

# Usage

## Basic concept

Visual terminal apps are at their core strings rendered onto the terminal.

The most basic prompt is a function returning a string that'll be rendered in the terminal. This function will run every time the prompt state change, and the new returned string will replace the previously rendered one. The prompt cursor appears after the string.

Wrapping the rendering function with `createPrompt()` will setup the rendering layer, inject the state management utilities, and wait until the `done` callback is called.

```ts
import { createPrompt } from '@inquirer/core';

const input = createPrompt((config, done) => {
  // Implement logic

  return '? My question';
});

// And it is then called as
const answer = await input({/* config */});
```

## Hooks

State management and user interactions are handled through hooks. Hooks are common [within the React ecosystem](https://react.dev/reference/react/hooks), and Inquirer reimplement the common ones.

### State hook

State lets a component “remember” information like user input. For example, an input prompt can use state to store the input value, while a list prompt can use state to track the cursor index.

`useState` declares a state variable that you can update directly.

The setter also accepts an updater function to compute the next state from the current one (mirroring React):

```ts
const [index, setIndex] = useState(0);

setIndex((current) => current + 1);
```

```ts
import { createPrompt, useState } from '@inquirer/core';

const input = createPrompt((config, done) => {
  const [index, setIndex] = useState(0);

  // ...
```

### Keypress hook

Almost all prompts need to react to user actions. In a terminal, this is done through typing.

`useKeypress` allows you to react to keypress events, and access the prompt line.

```ts
const input = createPrompt((config, done) => {
  useKeypress((key) => {
    if (key.name === 'enter') {
      done(answer);
    }
  });

  // ...
```

Behind the scenes, Inquirer prompts are wrappers around [readlines](https://nodejs.org/api/readline.html). Aside the keypress event object, the hook also pass the active readline instance to the event handler.

```ts
const input = createPrompt((config, done) => {
  useKeypress((key, readline) => {
    setValue(readline.line);
  });

  // ...
```

### Ref hook

Refs let a prompt hold some information that isn’t used for rendering, like a class instance or a timeout ID. Unlike with state, updating a ref does not re-render your prompt. Refs are an “escape hatch” from the rendering paradigm.

`useRef` declares a ref. You can hold any value in it, but most often it’s used to hold a timeout ID.

```ts
const input = createPrompt((config, done) => {
  const timeout = useRef(null);

  // ...
```

### Effect Hook

Effects let a prompt connect to and synchronize with external systems. This includes dealing with network or animations.

`useEffect` connects a component to an external system.

```ts
const chat = createPrompt((config, done) => {
  useEffect(() => {
    const connection = createConnection(roomId);
    connection.connect();
    return () => connection.disconnect();
  }, [roomId]);

  // ...
```

### Performance hook

A common way to optimize re-rendering performance is to skip unnecessary work. For example, you can tell Inquirer to reuse a cached calculation or to skip a re-render if the data has not changed since the previous render.

`useMemo` lets you cache the result of an expensive calculation.

```ts
const todoSelect = createPrompt((config, done) => {
  const visibleTodos = useMemo(() => filterTodos(todos, tab), [todos, tab]);

  // ...
```

### Async source hook

Prompts that fetch their data from an asynchronous source (an API, a database, a fuzzy search over a large list) need the same bookkeeping every time: run the fetch when the input changes, keep the previous results while a new fetch is pending, drop the results of fetches that were superseded, surface errors, and let the source cancel its work through an `AbortSignal`.

`useAsyncSource` handles all of it. Pass a `source` function and the dependencies it depends on, and read the snapshot it returns:

```ts
const autocomplete = createPrompt((config, done) => {
  const [query, setQuery] = useState('');

  const { value, status, error } = useAsyncSource(
    // Runs on mount and whenever `query` changes.
    ({ signal }) => fetchSuggestions(config.url, query, signal),
    [query],
  );

  // value: the latest settled results (undefined until the first fetch settles)
  // status: 'pending' while a fetch is in flight, 'ready' or 'error' once it settled
  // error: what the latest fetch threw or rejected with, if any
  // ...
```

### Rendering hooks

#### Prefix / loading

All default prompts, and most custom ones, uses a prefix at the beginning of the prompt line. This helps visually delineate different questions, and provides a convenient area to render a loading spinner.

`usePrefix` is a built-in hook to do this.

```ts
const input = createPrompt((config, done) => {
  const prefix = usePrefix({ status });

  return `${prefix} My question`;
});
```

#### List prompts (`@inquirer/core/list`)

When building a list-based prompt (like `select`, `checkbox`, or `search`), import `useListPrompt` (and `type Choice`) from `@inquirer/core/list`. It combines choice normalization, identity-based cursor navigation, in-place choice updates, and viewport pagination into a single hook.

It accepts `{ choices, pageSize?, loop?, initialActive?, extend?, renderItem }` and returns `{ choices, active, page }`:

- `choices`: non-separator read-only choice Proxy handles supporting `.forEach()`, `.filter()`, `.find()`, and 0-based digit lookup.
- `active`: the currently focused selectable choice handle (or `undefined` when no selectable choice exists), with fluent navigation (`active.next().setActive()`, `active.prev().setActive()` — automatically skipping separators and disabled choices), `active.isSelectable()`, `active.update(patch)`, and `active.toData()` (returns a plain unwrapped choice data object for user callbacks such as `validate`).
- `page`: the rendered paginated viewport string around `active`.

`renderItem` receives `{ item, index, choiceIndex, isActive }` (where `item` is either a choice handle or a `Separator`, and `choiceIndex` is the 0-based index among non-separator choices or `-1` for separators). Note that `renderItem` runs synchronously inside `useListPrompt` while computing `page`, so any state (`useState`, `makeTheme`, etc.) referenced inside `renderItem` must be declared before calling `useListPrompt`.

```ts
import {
  createPrompt,
  useKeypress,
  isDownKey,
  isUpKey,
  isEnterKey,
  Separator,
  ValidationError,
} from '@inquirer/core';
import { useListPrompt } from '@inquirer/core/list';

export default createPrompt((config, done) => {
  const { active, page } = useListPrompt({
    choices: config.choices,
    pageSize: config.pageSize,
    loop: config.loop,
    renderItem({ item, choiceIndex, isActive }) {
      if (Separator.isSeparator(item)) {
        return ` ${item.separator}`;
      }
      return `${isActive ? '>' : ' '} ${choiceIndex + 1}. ${item.name}`;
    },
  });

  if (!active) {
    throw new ValidationError('No selectable choices.');
  }

  useKeypress((key) => {
    if (isDownKey(key)) {
      active.next().setActive();
    } else if (isUpKey(key)) {
      active.prev().setActive();
    } else if (isEnterKey(key) && active.isSelectable()) {
      done(active.value);
    }
  });

  return `? ${config.message}\n${page}`;
});
```

##### Migrating from `usePagination`

`usePagination` has been removed from `@inquirer/core`'s public exports and replaced by `useListPrompt` from `@inquirer/core/list`.

**Choice-list prompts:** replace your manual `active` index state, local `normalizeChoices`/`isSelectable` helpers, and `usePagination({ items, active, pageSize, loop, renderItem })` call with a single `useListPrompt({ choices, pageSize, loop, initialActive, extend, renderItem })` imported from `@inquirer/core/list`:

- Move any `useState` / `makeTheme` values read inside `renderItem` **above** `useListPrompt` (`renderItem` runs synchronously while computing `page`).
- Replace index stepping with `active.next().setActive()` and `active.prev().setActive()` (which automatically skip separators and disabled choices).
- Replace array-replacement updates (`setItems(items.map(...))`) with `choice.update(patch)` or `choices.forEach(...)`.
- Call `choice.toData()` before handing choices to user callbacks (e.g. `validate`, `renderSelectedChoices`) so callbacks receive plain unwrapped data objects.

**Non-choice lists (arbitrary strings or custom objects):**

If your prompt still moves an interactive cursor through items, **wrapping into `useListPrompt` is the cleanest path** — you keep pointer-memory scrolling, multi-line wrapping, and keyboard navigation for free:

- **Primitive lists (`string[]`, `number[]`):** pass `choices: items` directly. Each primitive becomes `item.value` (with `item.name = String(item)`).
- **Arbitrary objects (`MyRow[]`):** wrap each object as `{ value: row }` inside `useMemo` (so the array reference stays stable across renders and does not reset `active`), then read `item.value` in `renderItem`:

```ts
export default createPrompt(
  (config: { rows: ReadonlyArray<MyRow>; pageSize?: number }, done) => {
    // Memoize wrapped objects so `choices` keeps a stable reference across renders.
    // For plain `string[]`, pass `choices: config.rows` directly without wrapping.
    const wrapped = useMemo(
      () => config.rows.map((row) => ({ value: row })),
      [config.rows],
    );

    const { active, page } = useListPrompt({
      choices: wrapped,
      pageSize: config.pageSize ?? 7,
      loop: false,
      renderItem({ item, isActive }) {
        if (Separator.isSeparator(item)) return ` ${item.separator}`;
        const row = item.value;
        return `${isActive ? '>' : ' '} ${row.label}`;
      },
    });

    if (!active) {
      throw new ValidationError('No selectable choices.');
    }

    useKeypress((key) => {
      if (isDownKey(key)) active.next().setActive();
      else if (isUpKey(key)) active.prev().setActive();
      else if (isEnterKey(key)) done(active.value);
    });

    return page;
  },
);
```

If your prompt renders a **non-interactive viewport or custom scroll offset** with no choice/cursor model (for example, a read-only log viewer), inline a small viewport slice instead:

```ts
function sliceWindow<T>(
  items: ReadonlyArray<T>,
  offset: number,
  pageSize: number,
): ReadonlyArray<T> {
  const maxStart = Math.max(0, items.length - pageSize);
  const start = Math.min(Math.max(0, offset - Math.floor(pageSize / 2)), maxStart);
  return items.slice(start, start + pageSize);
}
```

If you specifically need the previous infinite-loop pointer-memory heuristic with multi-line line-wrapping for a non-choice list, copy the self-contained implementation from `packages/core/src/lib/list/use-pagination.ts` in the Inquirer.js repository into your prompt.

**Coding-agent migration prompt:**

You can paste the following instructions into a coding agent to migrate a prompt from `usePagination` to `useListPrompt`:

```text
Migrate this prompt from `@inquirer/core`'s removed `usePagination` hook to `useListPrompt` from `@inquirer/core/list`.

Target API from `@inquirer/core/list`:
- `useListPrompt({ choices, pageSize?, loop?, initialActive?, extend?, renderItem })`
  returns `{ choices, active, page }`.
- `type Choice<Value>` for raw choice input shapes.
- `choices` is a read-only array of non-separator choice handles (supports `.forEach()`, `.filter()`, `.find()`, `.some()`, and 0-based indexing).
- `active` is the focused selectable choice handle (or `undefined`), exposing `isSelectable()`, `next()`, `prev()`, `setActive()`, `update(patch)`, and `toData()`. Navigation always skips separators and disabled choices.
- `renderItem({ item, index, choiceIndex, isActive })` receives either a choice handle or `Separator`, where `choiceIndex` is the 0-based index among non-separator choices (`-1` for separators).
- `initialActive(choices)` runs on mount and whenever the `choices` array reference changes.

Migration steps:
1. Remove `usePagination` from `@inquirer/core` imports and import `useListPrompt` (and `type Choice` if needed for public config types) from `@inquirer/core/list`.
2. Declare any `useState`, `makeTheme`, or derived values read by `renderItem` ABOVE `useListPrompt`, because `renderItem` executes synchronously inside `useListPrompt` while computing `page`.
3. For choice-list prompts:
   - Remove local `normalizeChoices`, `isSelectable`, manual `active` index `useState`, and bounds memos.
   - Move custom per-choice fields (e.g. `checked`) into `extend: (base, raw, index) => ({ ... })`.
   - Guard `!active` with `throw new ValidationError(...)` for static prompts (or handle `active === undefined` for async/filterable prompts).
   - Replace index stepping with `active.next().setActive()` / `active.prev().setActive()`.
   - Replace `setItems(items.map(...))` mutations with `choice.update(patch)` or `choices.forEach(...)`.
   - Replace `let separatorCount` / `let description` render-time closures with `choiceIndex` and `active.description`.
   - When passing choices to external user callbacks (`validate`, `renderSelectedChoices`, etc.), pass `choice.toData()` so callbacks receive plain unwrapped data objects rather than Proxy handles.
   - If the list updates asynchronously (like a search prompt), pass a fresh array reference (e.g. `setResults([...next])`) so `useListPrompt` re-normalizes and re-runs `initialActive`.
4. For non-choice lists:
   - If the prompt has an interactive cursor over primitive strings/numbers, pass `choices: items` directly and read `item.value` in `renderItem`.
   - If the prompt has an interactive cursor over arbitrary objects, wrap them in `useMemo(() => items.map((value) => ({ value })), [items])` so the reference stays stable across renders, and read `item.value` in `renderItem`.
   - If the prompt is a non-interactive/custom-scroll viewport with no cursor model, replace `usePagination` with a local slice window helper around the scroll offset (or inline `use-pagination.ts` if multi-line loop pointer memory is required).
5. Run typecheck, lint, and tests to verify behavior and snapshots remain intact.
```

## `createPrompt()` API

As we saw earlier, the rendering function should return a string, and eventually call `done` to close the prompt and return the answer.

```ts
const input = createPrompt((config, done) => {
  const [value, setValue] = useState();

  useKeypress((key, readline) => {
    if (key.name === 'enter') {
      done(answer);
    } else {
      setValue(readline.line);
    }
  });

  return `? ${config.message} ${value}`;
});
```

The rendering function can also return a tuple of 2 string (`[string, string]`.) The first string represents the prompt. The second one is content to render under the prompt, like an error message. The text input cursor will appear after the first string.

```ts
const number = createPrompt((config, done) => {
  // Add some logic here

  return [`? My question ${input}`, `! The input must be a number`];
});
```

### Typescript

If using typescript, `createPrompt` takes 2 generic arguments.

```ts
// createPrompt<Value, Config>
const input = createPrompt<string, { message: string }>(// ...
```

The first one is the type of the resolved value

```ts
const answer: string = await input();
```

The second one is the type of the prompt config; in other words the interface the created prompt will provide to users.

```ts
const answer = await input({
  message: 'My question',
});
```

### Context options

Every prompt created through `createPrompt()` takes a second, optional argument: the context, a bag of caller-environment options (input/output streams, cancellation, …). It's separate from the config on purpose — it configures _where_ the prompt runs, not _what_ it asks.

```ts
const answer = await input(
  { message: 'My question' },
  {
    input: process.stdin,
    output: process.stdout,
    signal: AbortSignal.timeout(5000),
    clearPromptOnDone: false,
    keepKeypressBuffer: false,
  },
);
```

| Property           | Type                    | Required | Description                                                                         |
| ------------------ | ----------------------- | -------- | ----------------------------------------------------------------------------------- |
| input              | `NodeJS.ReadableStream` | no       | The stdin stream (defaults to `process.stdin`)                                      |
| output             | `NodeJS.WritableStream` | no       | The stdout stream (defaults to `process.stdout`)                                    |
| clearPromptOnDone  | `boolean`               | no       | If true, clear the screen after the prompt is answered                              |
| keepKeypressBuffer | `boolean`               | no       | Keep keystrokes that were buffered in a TTY _before_ the prompt started (see below) |
| signal             | `AbortSignal`           | no       | An AbortSignal to cancel the prompt asynchronously                                  |

#### `keepKeypressBuffer`

When a prompt starts on a TTY, keystrokes the user typed _before_ the prompt existed are usually stale leftovers (a stray Enter dismissing a previous prompt, arrows pressed while the terminal wasn't under the prompt's control). By default those buffered keys are flushed and discarded, so the prompt starts with a clean slate.

If your program knows that buffered input is intentional type-ahead — for example the user typed their answer while a previous prompt was finishing — set `keepKeypressBuffer: true` and the prompt will read from the existing keystroke buffer instead of discarding it.

> [!WARNING]
> Only opt in when the pre-prompt keystrokes are genuinely intentional. In the wild, a TTY buffer holding leftover keystrokes is far more often noise the user doesn't want replayed into your prompt — the default discard exists for a reason.

## Matching keypresses

Writing a shortcut by hand — comparing `key.name` and remembering whether `key.ctrl` was held — gets the rules wrong: readline reports `ctrl+i` as `tab`, and a capital `A` arrives as `{ name: 'a', shift: true }`. `matchKeypress()` takes a spec instead, and `formatKey()` prints the same spec back as the string a user writes.

```ts
import { matchKeypress, formatKey } from '@inquirer/core';

matchKeypress(key, { name: 'a' }); // a (and A) — never ctrl+a
matchKeypress(key, { name: 'a', ctrl: true }); // ctrl+a
matchKeypress(key, 'ctrl+t'); // the string form, from config or a theme
matchKeypress(key, [{ name: 'up' }, { name: 'k' }]); // any of them
matchKeypress(key, null); // a shortcut the user turned off: never matches

formatKey({ name: 'tab', shift: true }); // 'shift+tab'
```

```ts
type KeySpec = {
  name: string; // readline's key.name: 'a', 'tab', 'enter', 'space', 'up'
  ctrl?: boolean | 'any'; // omitted = must NOT be held
  shift?: boolean | 'any'; // omitted or 'any' = not checked
};
```

A spec is a `KeySpec` or its string form, so a config or theme type writes it `KeySpec | string`.

`ctrl` is strict: a spec that did not name it does not fire on a chord (a shortcut written `a` never fires on `ctrl+a`). `shift` is only checked when written, because readline folds it into the letter (`A` is `{ name: 'a', shift: true }`) and terminals disagree about it on named keys. `'any'` is the explicit don't-care.

The string form is what users write in `config` and in a prompt's theme:

| String                    | Parsed spec                    | Note                                      |
| ------------------------- | ------------------------------ | ----------------------------------------- |
| `a`                       | `{ name: 'a' }`                | shift is not checked                      |
| `A`                       | `{ name: 'a', shift: true }`   | readline lowercases the name of a capital |
| `ctrl+t`                  | `{ name: 't', ctrl: true }`    | `control+` is accepted too                |
| `shift+tab`               | `{ name: 'tab', shift: true }` | chords combine: `ctrl+shift+a`            |
| `enter`, `return`, `⏎`    | `{ name: 'enter' }`            | readline reports `return` for `\r`        |
| `space`, `tab`, `up`, `↑` | `{ name: 'space' }` …          | the glyphs `formatKey()` prints           |
| `+`, `ctrl++`             | `{ name: '+' }`, ctrl          | a trailing `+` is the plus key            |

Five chords can never fire as shortcuts: the terminal sends the byte of another key for them, and the parser refuses them with the reason.

| Chord        | What readline reports instead     |
| ------------ | --------------------------------- |
| `ctrl+i`     | `tab`                             |
| `ctrl+j`     | `enter` (the line feed)           |
| `ctrl+m`     | `return` (Enter)                  |
| `ctrl+h`     | `backspace`                       |
| `ctrl+space` | a NUL byte, reported as `ctrl+\`` |

readline keeps its own line-editing chords (`ctrl+a`, `ctrl+e`, `ctrl+k`, `ctrl+u`, `ctrl+w`, `ctrl+b`, `ctrl+f`, `ctrl+d`, `ctrl+y`, `ctrl+l`): a prompt that owns a line clears it after the edit (`rl.clearLine(0)`), or restores its value.

## Key utilities

Listening for keypress events inside an inquirer prompt is a very common pattern. To ease this, we export a few utility functions taking in the keypress event object and return a boolean:

- `isEnterKey()`
- `isBackspaceKey()`
- `isSpaceKey()`
- `isTabKey()`
- `isShiftKey()` - true when shift is held
- `isUpKey()` - Note: pass `theme.keybindings` as the second argument to also handle vim and emacs keybindings (`k` and `ctrl+p`); without it, only the up arrow matches
- `isDownKey()` - Note: pass `theme.keybindings` as the second argument to also handle vim and emacs keybindings (`j` and `ctrl+n`); without it, only the down arrow matches
- `isNumberKey()` one of 1, 2, 3, 4, 5, 6, 7, 8, 9, 0

New code reads better with [`matchKeypress()`](#matching-keypresses): it takes the whole spec — modifiers included — and the string form a user writes. The helpers above are thin wrappers over it, kept for the prompts written before it.

Set `INQUIRER_KEYBINDINGS=vim`, `INQUIRER_KEYBINDINGS=emacs`, or `INQUIRER_KEYBINDINGS=vim,emacs` to enable alternative navigation keybindings globally. Prompt-level `theme.keybindings` values override the environment variable.

## Theming

Theming utilities will allow you to expose customization of the prompt style. Inquirer also has a few standard theme values shared across all the official prompts.

To allow standard customization:

```ts
import { createPrompt, usePrefix, makeTheme, type Theme } from '@inquirer/core';
import type { PartialDeep } from '@inquirer/type';

type PromptConfig = {
  theme?: PartialDeep<Theme>;
};

export default createPrompt<string, PromptConfig>((config, done) => {
  const theme = makeTheme(config.theme);

  const prefix = usePrefix({ status: 'idle', theme });

  return `${prefix} ${theme.style.highlight('hello')}`;
});
```

To setup a custom theme:

```ts
import { createPrompt, usePrefix, makeTheme, type Theme } from '@inquirer/core';
import type { PartialDeep } from '@inquirer/type';

type PromptTheme = {
  icon: string;
};

const promptTheme: PromptTheme = {
  icon: '!',
};

type PromptConfig = {
  theme?: PartialDeep<Theme<PromptTheme>>;
};

export default createPrompt<string, PromptConfig>((config, done) => {
  const theme = makeTheme(promptTheme, config.theme);

  const prefix = usePrefix({ status: 'idle', theme });

  return `${prefix} ${theme.icon}`;
});
```

The [default theme keys cover](https://github.com/SBoudrias/Inquirer.js/blob/main/packages/core/src/lib/theme.ts):

```ts
type DefaultTheme = {
  prefix: string | { idle: string; done: string };
  spinner: {
    interval: number;
    frames: string[];
  };
  keybindings: readonly ('emacs' | 'vim')[];
  style: {
    answer: (text: string) => string;
    message: (text: string, status: 'idle' | 'done' | 'loading') => string;
    error: (text: string) => string;
    defaultAnswer: (text: string) => string;
    help: (text: string) => string;
    highlight: (text: string) => string;
    key: (text: string) => string;
  };
};
```

# Examples

You can refer to any `@inquirer/prompts` prompts for real examples:

- [Confirm Prompt](https://github.com/SBoudrias/Inquirer.js/blob/main/packages/confirm/src/index.ts)
- [Input Prompt](https://github.com/SBoudrias/Inquirer.js/blob/main/packages/input/src/index.ts)
- [Password Prompt](https://github.com/SBoudrias/Inquirer.js/blob/main/packages/password/src/index.ts)
- [Editor Prompt](https://github.com/SBoudrias/Inquirer.js/blob/main/packages/editor/src/index.ts)
- [Select Prompt](https://github.com/SBoudrias/Inquirer.js/blob/main/packages/select/src/index.ts)
- [Checkbox Prompt](https://github.com/SBoudrias/Inquirer.js/blob/main/packages/checkbox/src/index.ts)
- [Rawlist Prompt](https://github.com/SBoudrias/Inquirer.js/blob/main/packages/rawlist/src/index.ts)
- [Expand Prompt](https://github.com/SBoudrias/Inquirer.js/blob/main/packages/expand/src/index.ts)

```ts
import { styleText } from 'node:util';
import {
  createPrompt,
  useState,
  useKeypress,
  isEnterKey,
  usePrefix,
  type Status,
} from '@inquirer/core';

const confirm = createPrompt<boolean, { message: string; default?: boolean }>(
  (config, done) => {
    const [status, setStatus] = useState<Status>('idle');
    const [value, setValue] = useState('');
    const prefix = usePrefix({});

    useKeypress((key, rl) => {
      if (isEnterKey(key)) {
        const answer = value ? /^y(es)?/i.test(value) : config.default !== false;
        setValue(answer ? 'yes' : 'no');
        setStatus('done');
        done(answer);
      } else {
        setValue(rl.line);
      }
    });

    let formattedValue = value;
    let defaultValue = '';
    if (status === 'done') {
      formattedValue = styleText('cyan', value);
    } else {
      defaultValue = styleText('dim', config.default === false ? ' (y/N)' : ' (Y/n)');
    }

    const message = styleText('bold', config.message);
    return `${prefix} ${message}${defaultValue} ${formattedValue}`;
  },
);

/**
 *  Which then can be used like this:
 */
const answer = await confirm({ message: 'Do you want to continue?' });
```

# License

Copyright (c) 2023 Simon Boudrias (twitter: [@vaxilart](https://twitter.com/Vaxilart))<br/>
Licensed under the MIT license.
