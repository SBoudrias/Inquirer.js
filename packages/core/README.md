# `@inquirer/core`

Use `@inquirer/core` to build a custom terminal prompt when the [built-in prompts](https://github.com/SBoudrias/Inquirer.js/tree/main/packages/prompts) don’t fit. You write a function that returns what to show, handle keys with hooks, and tell Inquirer when the answer is ready.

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

## Start with a prompt that takes text

Pass a render function to `createPrompt`. Inquirer calls it when the prompt starts and again when state changes. The string you return replaces the previous display; calling `done(answer)` resolves the caller’s promise.

Save this as `project-name.ts`:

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
        setValue('');
        setError('A project name is required.');
      }
    } else {
      setValue(rl.line);
      setError(undefined);
    }
  });

  return [`? ${config.message} ${value}`, error];
});
```

Call it from your CLI:

```ts
import { projectName } from './project-name.ts';

const name = await projectName({ message: 'Project name?' });
```

The two type arguments to `createPrompt` are the answer type and the caller’s config type. The config says what to ask; the render function decides what to show. Here it returns `[mainLine, error]` so the error appears below the question without moving the input cursor there. If there is nothing to show below the main line, you can return a single string instead.

## Read keys and keep state

`useKeypress((key, rl) => …)` gives you the key event and Node’s readline instance. Read `rl.line` while the user types, but submit the value you saved in state: readline clears its line on Enter.

For shortcuts, use `matchKeypress(key, spec)`. Write keys as strings like `'a'`, `'?'`, `'ctrl+t'`, or `'shift+tab'`, or as an object like `{ name: 't', ctrl: true }`. Modifiers must match exactly: `'a'` won’t match `ctrl+a` or `A`. `null` and `undefined` never match; an invalid spec such as `'hyper+a'` throws a `ValidationError`. Use `formatKey('ctrl+t')` to label the shortcut in a help line.

Call hooks in the same order on every render, before any early return. Use `useState` for values that affect what you draw; when an update depends on the previous value, use a setter like `setCount((count) => count + 1)`. Use `useRef` for a value you need to keep without redrawing, such as a timer ID. Use `useMemo` to keep a derived value until its dependencies change, and `useEffect` to start work like a timer or subscription and return its cleanup.

## Render a list of choices

Import `useListPrompt` from `@inquirer/core/list` to paginate the choices around the highlighted item. You provide the row text and decide which keys move the highlight or accept the choice.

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

const template = await projectTemplate({
  message: 'Project template?',
  choices: [{ name: 'TypeScript', value: 'ts' }, 'JavaScript'],
});
```

`next()` and `prev()` skip separators and disabled choices. `page` is the visible slice of the list; set `pageSize` to change its size or `loop: false` to stop at either end. Keep the same `choices` array until you have a new list, since a new array resets the highlight. `renderItem` runs inside the hook, so define any values it reads before calling `useListPrompt`.

For a checklist, use `extend` to add a `checked` field and `choice.update({ checked: !choice.checked })` to toggle it. To pass a choice to a caller’s callback, use `choice.toData()` for a plain data object.

## Load choices as the user types

Use `useAsyncSource(source, deps)` when your choices depend on a query. It calls the source on the first render and when a dependency changes. Pass the supplied `signal` to your lookup so it can stop when replaced or when the prompt ends. The hook ignores results from superseded lookups.

For example, inside a search prompt that takes a `config.source` function:

```ts
const [query, setQuery] = useState('');
const results = useAsyncSource(
  ({ signal }) => config.source(query, { signal }),
  [config.source, query],
);
```

Each render gets a snapshot. `results.value` holds the last successful value while a new lookup runs; it’s `undefined` before the first success or after a failure. Use `results.status` (`'pending'`, `'ready'`, or `'error'`) to decide what to display, and read `results.error` to show a failure. If you need to act on every completed lookup, `results.version` increments on each success or failure, even when the value is unchanged.

Update `query` from `rl.line` and pass `results.value` to `useListPrompt` (use a shared empty array when there’s no value). Before accepting a choice, check `results.pending`. It’s `true` from the render where the dependencies change until the lookup for those dependencies settles. That includes a synchronous lookup: `status` can still be `'ready'` from the previous lookup even though its choices no longer match the query.

## Show progress and the final answer

Call `usePrefix({ status })` for Inquirer’s standard prefix. Use `'idle'` while waiting for input, `'loading'` for work such as async validation, and `'done'` for the final display. The loading spinner appears after a short delay so quick operations don’t cause a flash.

If callers should be able to style the prompt, accept `theme?: PartialDeep<Theme>` (`Theme` from `@inquirer/core`, `PartialDeep` from `@inquirer/type`). Merge their overrides with `makeTheme(config.theme)` and use that theme for both the prefix and the text:

```ts
const theme = useMemo(() => makeTheme(config.theme), [config.theme]);
const prefix = usePrefix({ status, theme });
const line = theme.style.statusLine({
  prefix,
  message: theme.style.message(config.message, status),
  answer: status === 'done' ? theme.style.answer(value) : value,
});
```

For list navigation with optional Vim or Emacs keys, pass `theme.keybindings` to `isUpKey` and `isDownKey`. `makeTheme` reads `INQUIRER_KEYBINDINGS` unless the caller supplies `keybindings`.

When an answer is valid, update the state used for the final display, then call `done(answer)`. The value can differ from the text you show: `projectTemplate` displays the choice name but returns its value.

## Call and test the prompt

The caller can pass a second argument, `context`, for settings that apply to the session rather than to the question. For example, `{ signal: AbortSignal.timeout(5000) }` cancels the prompt after five seconds. `input` and `output` override stdin and stdout, and `clearPromptOnDone: true` removes the prompt’s display when it finishes. An aborted prompt rejects with `AbortPromptError`; Ctrl+C rejects with `ExitPromptError`.

Use [`@inquirer/testing`](https://github.com/SBoudrias/Inquirer.js/tree/main/packages/testing) to feed keys to your prompt and check what it shows and returns:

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

For full examples, see [input](https://github.com/SBoudrias/Inquirer.js/blob/main/packages/input/src/index.ts) for text and validation, [checkbox](https://github.com/SBoudrias/Inquirer.js/blob/main/packages/checkbox/src/index.ts) for checked choices, and [search](https://github.com/SBoudrias/Inquirer.js/blob/main/packages/search/src/index.ts) for a list that changes as the user types.

# License

Copyright (c) 2023 Simon Boudrias (twitter: [@vaxilart](https://twitter.com/Vaxilart))<br/>
Licensed under the MIT license.
