# `@inquirer/core`

The framework the [Inquirer prompts](https://github.com/SBoudrias/Inquirer.js/tree/main/packages/prompts) are built on. A prompt is a render function: it receives the caller's config and a `done` callback, returns the text to display, holds its state, keys and effects in hooks modeled on React's (without JSX), and resolves the answer with `done(value)`.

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

## A text prompt

```ts
import { createPrompt, isEnterKey, useKeypress, useState } from '@inquirer/core';

export const projectName = createPrompt<string, { message: string }>((config, done) => {
  const [value, setValue] = useState('');
  const [error, setError] = useState<string>();

  useKeypress((key, rl) => {
    if (isEnterKey(key)) {
      const name = value.trim();
      if (name) {
        setValue(name);
        done(name);
      } else {
        setError('A project name is required.');
      }
    } else {
      setValue(rl.line);
      setError(undefined);
    }
  });

  return [`? ${config.message} ${value}`, error];
});

const name = await projectName({ message: 'Project name?' });
```

`createPrompt<Value, Config>(view)` returns a prompt `(config: Config, context?: Context) => Promise<Value>`. The view runs on start and after every state change, and each frame replaces the previous one. It returns a string, or a `[content, bottomContent]` tuple: the cursor stays at the end of `content`, and `bottomContent` (an error, a help line) renders below it. `done(value)` resolves the promise; the frame rendered for the state set in the same handler stays on screen as the answered prompt.

## Hooks

Hooks are called in the same order on every render: never in a condition, a loop, or after an early return.

| Hook                                        | Returns and behavior                                                                                                                      |
| ------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `useState(initial)`                         | `[value, setValue]`. Setting a value re-renders; the setter also takes an updater, `setCount((count) => count + 1)`.                      |
| `useRef(initial)`                           | `{ current }`, kept across renders. Writing it does not re-render: timers, handles, instances.                                            |
| `useMemo(fn, deps)`                         | The result of `fn`, recomputed when a dependency changes.                                                                                 |
| `useEffect((rl) => cleanup?, deps)`         | Runs after the render when a dependency changes, with the readline. The cleanup runs before the next run and when the prompt settles.     |
| `useKeypress((key, rl) => void \| Promise)` | Called on every keypress. State set in the handler renders once, after it returns; an error it throws or rejects with rejects the prompt. |
| `useBusy(busy)`                             | While `busy`, the prompt takes no key: no handler runs and readline gets none but the ways out ([keys](#keys)).                           |
| `usePrefix({ status, theme })`              | The line's prefix, or a spinner while `status` is `'loading'` ([status and theme](#status-and-theme)).                                    |
| `useAsyncSource(source, deps)`              | A snapshot of an async lookup ([async sources](#async-sources)).                                                                          |
| `useListPrompt(options)`                    | From `@inquirer/core/list`: choices, the active one, and the visible page ([lists](#lists)).                                              |

`rl.line` is readline's current line. Readline empties it on Enter, so the answer comes from state, as `value` does above.

## Keys

A keypress is `{ name, ctrl, shift, sequence? }`; `sequence` is what the terminal sent, the only field for a character with no name (`?`, `*`, `é`).

`matchKeypress(key, spec)` tells whether a keypress is the key `spec` names. A spec is the key as written in a help line (`'a'`, `'ctrl+t'`, `'shift+tab'`, `'?'`) or an object (`{ name: 't', ctrl: true }`); `null` and `undefined` never match, so a shortcut turned off needs no special case. Modifiers are strict: `'a'` matches neither `A` nor `ctrl+a`, and `'A'` is the shifted letter. A malformed spec (`''`, `'hyper+a'`) throws a `ValidationError`.

```ts
useKeypress((key) => {
  if (isEnterKey(key)) done(value);
  else if (matchKeypress(key, 'ctrl+t')) setRevealed(!revealed);
});
```

`formatKey(key)` is the label of a spec or a keypress, itself a spec that matches the same keys: `formatKey({ name: 't', ctrl: true })` is `'ctrl+t'`, `formatKey('shift+enter')` is `'shift+⏎'`, and a keypress with no name is its character (`'?'`).

The shorthands are `matchKeypress` on one key: `isEnterKey` (Enter, which readline also reports as `return`), `isBackspaceKey`, `isSpaceKey`, `isTabKey` (not `shift+tab`) and `isNumberKey` (`0` to `9`); `isShiftKey` tells whether shift is held. `isUpKey(key, keybindings)` and `isDownKey(key, keybindings)` match the arrows, plus `k`/`j` when `keybindings` holds `'vim'` and `ctrl+p`/`ctrl+n` when it holds `'emacs'`. Prompts pass `theme.keybindings`, which defaults to the `INQUIRER_KEYBINDINGS` environment variable (`vim`, `emacs` or `vim,emacs`); a theme's own `keybindings` overrides it.

`key.preventDefault()` keeps a key away from readline: its line, cursor, history and kill ring stay as they were. Readline gets the key once the handler reads `rl`, returns or awaits, so `rl.line` read after deciding already holds the edit. Ctrl+C and Ctrl+Z always reach readline.

```ts
useKeypress(async (key, rl) => {
  if (matchKeypress(key, 'ctrl+t')) {
    key.preventDefault(); // the toggle types nothing
    setRevealed(!revealed);
  } else if (isEnterKey(key)) {
    key.preventDefault(); // a rejected answer stays on the line
    const isValid = await config.validate(value);
    // ...
  } else {
    setValue(rl.line);
  }
});
```

A prompt that validates an answer is busy: `useBusy(status !== 'idle')` keeps every key from its handlers and from readline, so the answer on the line stays as it is. Only the ways out still reach readline: Ctrl+C and Ctrl+Z, and Ctrl+D on an empty line, which ends the input. A prompt with several `useBusy` calls is busy while any of them says so. `useBusy` draws nothing: `usePrefix` shows the spinner.

```ts
const [status, setStatus] = useState<Status>('idle');
useBusy(status !== 'idle');

useKeypress(async (key) => {
  if (isEnterKey(key)) {
    setStatus('loading'); // the next key finds the prompt busy
    const isValid = await config.validate(value);
    setStatus('idle');
    // ...
  }
});
```

A prompt that handles every key itself, like a list, shows no line for readline to edit. `createPrompt(view, { editableLine: false })` keeps every key from readline but Ctrl+C, Ctrl+Z and Ctrl+D, which ends the input, so the handlers need no `preventDefault()`. They still get every key, unless the prompt is busy.

## Lists

`useListPrompt` (and `type Choice`) come from `@inquirer/core/list`. The hook normalizes the choices, tracks the active one, and renders the page around it; the prompt maps keys to moves and to the answer.

```ts
import {
  createPrompt,
  isDownKey,
  isEnterKey,
  isUpKey,
  Separator,
  useKeypress,
  useState,
} from '@inquirer/core';
import { useListPrompt, type Choice } from '@inquirer/core/list';

type Config = {
  message: string;
  choices: ReadonlyArray<string | Choice<string> | Separator>;
};

export const projectTemplate = createPrompt<string, Config>((config, done) => {
  const [selected, setSelected] = useState<string>();
  const { active, page } = useListPrompt({
    choices: config.choices,
    renderItem({ item, isActive }) {
      if (Separator.isSeparator(item)) return item.separator;
      const suffix = item.disabled ? ' (unavailable)' : '';
      return `${isActive ? '>' : ' '} ${item.name}${suffix}`;
    },
  });

  useKeypress((key) => {
    if (!active) return;
    if (isDownKey(key)) active.next().setActive();
    else if (isUpKey(key)) active.prev().setActive();
    else if (isEnterKey(key) && active.isSelectable()) {
      setSelected(active.name);
      done(active.value);
    }
  });

  const question = `? ${config.message}`;
  if (selected !== undefined) return `${question} ${selected}`;
  return [question, active ? page : 'No templates available.'];
});
```

`useListPrompt({ choices, pageSize?, loop?, initialActive?, extend?, renderItem })` returns `{ choices, active, page }`:

- `choices`: the non-separator choices, as read-only handles.
- `active`: the focused choice, or `undefined` when none is selectable. `next()` and `prev()` skip separators but stop on disabled choices (stopping at either end with `loop: false`), so the prompt must check `isSelectable()` before it accepts the active choice, `setActive()` focuses a choice, `update(patch)` changes it in place, and `toData()` copies it into plain data for a caller's callback (`validate`).
- `page`: the visible slice, `pageSize` lines tall.

A choice is a value, a `{ value, name?, short?, description?, disabled? }` object, or a `Separator`. `extend(choice, raw, index)` adds fields to each choice, such as a checkbox's `checked`, toggled with `choice.update({ checked: !choice.checked })`. `renderItem({ item, index, choiceIndex, isActive })` runs inside the hook, so state and theme values it reads are declared before the call; `choiceIndex` counts choices only, and is `-1` on a separator. A new `choices` array re-normalizes the list and runs `initialActive` again (the first selectable choice by default); a list that changes only on new data keeps one array, wrapped in `useMemo` when it is built in the render.

`useListPrompt` replaced `usePagination` in v14. A prompt that migrates drops its active index state, its own `normalizeChoices`/`isSelectable` helpers and its `usePagination` call; moves per-choice fields into `extend`; steps with `active.next()`/`active.prev()`; edits choices with `update` instead of replacing the array; and hands `toData()` to callbacks. A viewport with no cursor (a log viewer) slices its items itself.

## Async sources

`useAsyncSource(source, deps)` runs `source({ signal })` on the first render and whenever a dependency changes, and returns a snapshot of its latest settled result. `signal` aborts when a newer run supersedes this one or the prompt settles; a superseded run never lands.

```ts
const [query, setQuery] = useState('');
const results = useAsyncSource(
  ({ signal }) => config.source(query, { signal }),
  [config.source, query],
);
```

| Field     | Value                                                                                                                           |
| --------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `status`  | `'pending'` while a run is in flight, `'ready'` once it settled with a value, `'error'` once it threw or rejected.              |
| `value`   | The latest settled value, kept while a new run is pending; `undefined` before the first settle and after an error.              |
| `error`   | What the latest run threw or rejected with.                                                                                     |
| `version` | Increments on every settle, so a consumer can react to each batch even when the values repeat.                                  |
| `pending` | `true` while `value` answers older `deps` than this render's: from the render that changed them until the run for them settles. |

A synchronous source settles one microtask later. Its `status` stays `'ready'` through that microtask, so it never draws a pending frame, while `pending` is already `true`: a prompt that accepts an answer checks `pending`, since the choices on screen may not match the current query yet.

## Status and theme

`usePrefix({ status, theme })` returns the theme's prefix for `status`: `'idle'` while the prompt takes input, `'done'` once answered, `'loading'` during async work such as validation, where a spinner replaces the prefix after 300 ms so short work never flickers. A custom status reads `theme.prefix[status]` and falls back to the idle prefix.

`makeTheme(...themes)` deep-merges the themes left to right over the default one; a key set to `undefined` keeps the earlier value. A prompt accepts `theme?: PartialDeep<Theme<Extension>>` (`PartialDeep` from `@inquirer/type`) and merges its own defaults with the caller's:

```ts
import { createPrompt, makeTheme, useMemo, usePrefix, type Theme } from '@inquirer/core';
import type { PartialDeep } from '@inquirer/type';

type ProjectTheme = { icon: string };
const projectTheme: ProjectTheme = { icon: '!' };

type Config = { message: string; theme?: PartialDeep<Theme<ProjectTheme>> };

export const notice = createPrompt<void, Config>((config, done) => {
  const theme = useMemo(() => makeTheme(projectTheme, config.theme), [config.theme]);
  const prefix = usePrefix({ status: 'idle', theme });

  return theme.style.statusLine({
    prefix,
    message: `${theme.icon} ${theme.style.message(config.message, 'idle')}`,
  });
});
```

The default theme ([`theme.ts`](https://github.com/SBoudrias/Inquirer.js/blob/main/packages/core/src/lib/theme.ts)) holds `prefix`, `spinner` (`interval`, `frames`), `keybindings`, and the `style` functions: `answer`, `message`, `error`, `defaultAnswer`, `help`, `highlight`, `key`, `statusLine` (joins prefix, message, default value and answer) and `keysHelpTip`.

A theme's `shortcuts` record maps actions to keys. Each key is replaced whole by a later theme: `{ name: 'r' }` over `{ name: 't', ctrl: true }` keeps no `ctrl`. `makeTheme` throws a `ValidationError` when two actions share a key, or when a key can never arrive: a plain Enter, which submits (`'ctrl+enter'` and `'shift+enter'` can), or a chord the terminal sends as another key (`ctrl+i` is Tab, `ctrl+m` is Enter). A shortcut on a key a navigation mode reads (`j`/`k` for `vim`, `ctrl+n`/`ctrl+p` for `emacs`) removes that mode from `keybindings`, so the shortcut fires and the arrows still move.

## Context and errors

The prompt's second argument configures where it runs, apart from what it asks:

```ts
const name = await projectName(
  { message: 'Project name?' },
  { signal: AbortSignal.timeout(5000) },
);
```

| Property             | Type                    | Effect                                                                                          |
| -------------------- | ----------------------- | ----------------------------------------------------------------------------------------------- |
| `input`              | `NodeJS.ReadableStream` | The stream keys are read from (default `process.stdin`).                                        |
| `output`             | `NodeJS.WritableStream` | The stream frames render to (default `process.stdout`); the prompt never ends it.               |
| `signal`             | `AbortSignal`           | Aborting it rejects the prompt with `AbortPromptError`.                                         |
| `clearPromptOnDone`  | `boolean`               | When `true`, the prompt is erased once answered instead of leaving its last frame.              |
| `keepKeypressBuffer` | `boolean`               | When `true`, keys typed into a TTY before the prompt started reach it instead of being dropped. |

On a TTY, keys buffered before the prompt starts are dropped by default: they are most often leftovers, like the Enter that answered the previous prompt. `keepKeypressBuffer: true` fits a caller that knows the buffered keys are type-ahead meant for this prompt.

A prompt rejects with `AbortPromptError` (`cause` is the signal's reason) when its signal aborts, and with `ExitPromptError` on Ctrl+C or when a TTY input closes. `ValidationError` reports a malformed key or theme; `HookError`, a hook used outside a prompt's render or after the prompt settled. An error thrown by the view or a keypress handler rejects the prompt with that error.

## Testing

[`@inquirer/testing`](https://github.com/SBoudrias/Inquirer.js/tree/main/packages/testing) renders a prompt against fake streams, feeds it keys, and reads the screen and the answer:

```ts
import { render } from '@inquirer/testing';
import { expect, test } from 'vitest';
import { projectName } from './project-name.ts';

test('a blank project name is rejected', async () => {
  const { answer, events, getScreen } = await render(projectName, {
    message: 'Project name?',
  });

  events.keypress('enter');
  expect(getScreen()).toContain('A project name is required.');

  events.type('my-project');
  events.keypress('enter');
  await expect(answer).resolves.toBe('my-project');
});
```

## Examples

The built-in prompts are written on this package: [input](https://github.com/SBoudrias/Inquirer.js/blob/main/packages/input/src/index.ts) (text, validation, theme), [password](https://github.com/SBoudrias/Inquirer.js/blob/main/packages/password/src/index.ts), [confirm](https://github.com/SBoudrias/Inquirer.js/blob/main/packages/confirm/src/index.ts), [editor](https://github.com/SBoudrias/Inquirer.js/blob/main/packages/editor/src/index.ts), [select](https://github.com/SBoudrias/Inquirer.js/blob/main/packages/select/src/index.ts) and [checkbox](https://github.com/SBoudrias/Inquirer.js/blob/main/packages/checkbox/src/index.ts) (lists, `extend`), [rawlist](https://github.com/SBoudrias/Inquirer.js/blob/main/packages/rawlist/src/index.ts), [expand](https://github.com/SBoudrias/Inquirer.js/blob/main/packages/expand/src/index.ts), and [search](https://github.com/SBoudrias/Inquirer.js/blob/main/packages/search/src/index.ts) (`useAsyncSource` and a list that follows the query).

# License

Copyright (c) 2023 Simon Boudrias (twitter: [@vaxilart](https://twitter.com/Vaxilart))<br/>
Licensed under the MIT license.
