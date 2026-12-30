# `@inquirer/checkbox`

Simple interactive command line prompt to display a list of checkboxes (multi select).

![Checkbox prompt](https://cdn.rawgit.com/SBoudrias/Inquirer.js/28ae8337ba51d93e359ef4f7ee24e79b69898962/assets/screenshots/checkbox.svg)

# Installation

<table>
<tr>
  <th>yarn</th>
  <th>pnpm</th>
</tr>
<tr>
<td>

```sh
yarn add @inquirer/prompts
```

</td>
<td>

```sh
pnpm add @inquirer/prompts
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
bun add @inquirer/prompts
```

</td>
<td>

```sh
deno add npm:@inquirer/prompts
```

</td>
</tr>
<tr>
<th colSpan="2">npm</th>
</tr>
<tr>
<td colSpan="2">

```sh
npm install @inquirer/prompts
```

</td>
</tr>
<tr>
<td colSpan="2" align="center">Or</td>
</tr>
<tr>
  <th>yarn</th>
  <th>pnpm</th>
</tr>
<tr>
<td>

```sh
yarn add @inquirer/checkbox
```

</td>
<td>

```sh
pnpm add @inquirer/checkbox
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
bun add @inquirer/checkbox
```

</td>
<td>

```sh
deno add npm:@inquirer/checkbox
```

</td>
</tr>
<tr>
<th colSpan="2">npm</th>
</tr>
<tr>
<td colSpan="2">

```sh
npm install @inquirer/checkbox
```

</td>
</tr>
</table>

On Deno, prompts detect the terminal's unicode and color support from the environment, so run your script with `--allow-env`.

# Usage

```js
import { checkbox, Separator } from '@inquirer/prompts';
// Or
// import checkbox, { Separator } from '@inquirer/checkbox';

const answer = await checkbox({
  message: 'Select a package manager',
  choices: [
    { name: 'npm', value: 'npm' },
    { name: 'yarn', value: 'yarn' },
    new Separator(),
    { name: 'pnpm', value: 'pnpm', disabled: true },
    {
      name: 'pnpm',
      value: 'pnpm',
      disabled: '(pnpm is not available)',
    },
  ],
});
```

## Options

| Property  | Type                                    | Required | Description                                                                                                                                                                                           |
| --------- | --------------------------------------- | -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| message   | `string`                                | yes      | The question to ask                                                                                                                                                                                   |
| choices   | `Choice[]`                              | yes      | List of the available choices.                                                                                                                                                                        |
| pageSize  | `number`                                | no       | By default, lists of choice longer than 7 will be paginated. Use this option to control how many choices will appear on the screen at once.                                                           |
| loop      | `boolean`                               | no       | Defaults to `true`. When set to `false`, the cursor will be constrained to the top and bottom of the choice list without looping.                                                                     |
| required  | `boolean`                               | no       | When set to `true`, ensures at least one choice must be selected.                                                                                                                                     |
| validate  | `async (Choice[]) => boolean \| string` | no       | On submit, validate the choices. When returning a string, it'll be used as the error message displayed to the user. Note: returning a rejected promise, we'll assume a code error happened and crash. |
| shortcuts | [See Shortcuts](#Shortcuts)             | no       | Customize shortcut keys for `all` and `invert`. Takes precedence over `theme.shortcuts`.                                                                                                              |
| theme     | [See Theming](#Theming)                 | no       | Customize look of the prompt.                                                                                                                                                                         |

`Separator` objects can be used in the `choices` array to render non-selectable lines in the choice list. By default it'll render a line, but you can provide the text as argument (`new Separator('-- Dependencies --')`). This option is often used to add labels to groups within long list of options.

### `Choice` object

The `Choice` object is typed as

```ts
type Choice<Value> = {
  value: Value;
  name?: string;
  checkedName?: string;
  description?: string;
  short?: string;
  checked?: boolean;
  disabled?: boolean | string;
};
```

Here's each property:

- `value`: The value is what will be returned by `await checkbox()`.
- `name`: This is the string displayed in the choice list.
- `checkedName`: Alternative `name` (or format) displayed when the choice is checked.
- `description`: Option for a longer description string that'll appear under the list when the cursor highlight a given choice.
- `short`: Once the prompt is done (press enter), we'll use `short` if defined to render next to the question. By default we'll use `name`.
- `checked`: If `true`, the option will be checked by default.
- `disabled`: Disallow the option from being selected. If `disabled` is a string, it'll be used as a help tip explaining why the choice isn't available.

Also note the `choices` array can contain `Separator`s to help organize long lists.

`choices` can also be an array of string, in which case the string will be used both as the `value` and the `name`.

## Keybindings

Set `INQUIRER_KEYBINDINGS=vim`, `INQUIRER_KEYBINDINGS=emacs`, or `INQUIRER_KEYBINDINGS=vim,emacs` to enable alternative navigation keybindings globally.

You can override the environment setting per prompt with `theme.keybindings`.

With `vim`, `j` and `k` move through the list, in either case. If a shortcut uses one of those keys (`j`, `J`, `k` or `K`), vim navigation is turned off for that prompt, so the shortcut works and the arrow keys still move. A shortcut on `ctrl+j` or `ctrl+k` leaves vim navigation on. Likewise with `emacs`: a shortcut on `ctrl+p` or `ctrl+n` (with or without shift) turns emacs navigation off for that prompt.

## Shortcuts

The `all` and `invert` actions have shortcut keys, `a` and `i` by default. Set them with the `shortcuts` option, or with `theme.shortcuts` to share them across prompts; `shortcuts` takes precedence. Set one to `null` to disable it.

```ts
type Shortcuts = {
  all?: KeySpec | string | null; // default: 'a'
  invert?: KeySpec | string | null; // default: 'i'
};
```

A key is written as a string (`'a'`, `'ctrl+a'`, `'shift+tab'`) or as a `KeySpec` object (`{ name: 'a', ctrl: true }`), the type exported by `@inquirer/core`. See [Matching keypresses](https://github.com/SBoudrias/Inquirer.js/tree/main/packages/core#matching-keypresses) for the full syntax.

```ts
await checkbox({
  message: 'Select',
  choices,
  shortcuts: { all: 'ctrl+a', invert: null },
});
await checkbox({
  message: 'Select',
  choices,
  theme: { shortcuts: { invert: 'ctrl+t' } },
});
```

| String             | Matches                  | Notes                             |
| ------------------ | ------------------------ | --------------------------------- |
| `a`                | `a`, `A`                 | never `ctrl+a`                    |
| `A`                | `A`                      | only the capital                  |
| `ctrl+a`           | `ctrl+a`, `ctrl+shift+a` | `control+a` works too             |
| `shift+tab`        | `shift+tab`              | modifiers combine: `ctrl+shift+a` |
| `enter`, `⏎`       | Enter                    |                                   |
| `space`, `up`, `↑` | that key                 | the arrows also take a glyph      |

The help line shows the configured keys. With `shortcuts: { all: 'ctrl+a' }`:

```
↑↓ navigate • space select • ctrl+a all • i invert • ⏎ submit
```

The prompt checks the shortcuts when it starts:

- `ctrl+i`, `ctrl+j`, `ctrl+m`, `ctrl+h` and `ctrl+space` are rejected with a `ValidationError`: terminals send them as `tab`, Enter, Enter, `backspace` and a NUL byte, so they can never fire.
- Two shortcuts that fire on the same keypress are rejected with a `ValidationError` naming both actions. That covers the same key twice, and overlapping keys like `a` and `A` (`a` also matches the capital).
- A shortcut on one of the prompt's own keys (`space`, Enter, the arrows) is ignored, and left out of the help line: the prompt's own action runs instead. With ctrl held they are free, so a shortcut on `ctrl+enter` or `ctrl+up` works.

Shortcuts on readline's line-editing chords (`ctrl+a`, `ctrl+e`, `ctrl+k`, `ctrl+u`, `ctrl+w`, `ctrl+b`, `ctrl+f`, `ctrl+d`, `ctrl+y`, `ctrl+l`) work as expected: the prompt discards what readline does with them.

## Theming

You can theme a prompt by passing a `theme` object option. The theme object only need to includes the keys you wish to modify, we'll fallback on the defaults for the rest.

```ts
type Theme = {
  prefix: string | { idle: string; done: string };
  spinner: {
    interval: number;
    frames: string[];
  };
  style: {
    answer: (text: string) => string;
    message: (text: string, status: 'idle' | 'done' | 'loading') => string;
    error: (text: string) => string;
    defaultAnswer: (text: string) => string;
    help: (text: string) => string;
    highlight: (text: string) => string;
    key: (text: string) => string;
    disabled: (text: string) => string;
    description: (text: string) => string;
    renderSelectedChoices: <T>(
      selectedChoices: ReadonlyArray<Choice<T>>,
      allChoices: ReadonlyArray<Choice<T>>,
    ) => string;
    keysHelpTip: (keys: [key: string, action: string][]) => string | undefined;
  };
  icon: {
    checked: string;
    unchecked: string;
    cursor: string;
    disabledChecked: string;
    disabledUnchecked: string;
  };
  i18n: { disabledError: string };
  shortcuts: {
    all: KeySpec | string | null;
    invert: KeySpec | string | null;
  };
  keybindings: readonly ('emacs' | 'vim')[];
};
```

### `theme.shortcuts`

The keys of the `all` and `invert` shortcuts, as strings or `KeySpec` objects. `null` disables one. The `shortcuts` option overrides these for a single prompt. See [Shortcuts](#Shortcuts) for the key syntax and the checks the prompt runs.

```js
await checkbox({
  message: 'Select',
  choices,
  theme: { shortcuts: { all: 'ctrl+a', invert: null } },
});
```

### `theme.style.keysHelpTip`

This function allows you to customize the keyboard shortcuts help tip displayed below the prompt. It receives an array of key-action pairs and should return a formatted string. You can also hook here to localize the labels to different languages. Each key is written the way `shortcuts` and `theme.shortcuts` take it (`'ctrl+a'`, `'⏎'`).

It can also returns `undefined` to hide the help tip entirely.

```js
theme: {
  style: {
    keysHelpTip: (keys) => {
      // Return undefined to hide the help tip completely
      return undefined;

      // Or customize the formatting. Or localize the labels.
      return keys.map(([key, action]) => `${key}: ${action}`).join(' | ');
    };
  }
}
```

# License

Copyright (c) 2023 Simon Boudrias (twitter: [@vaxilart](https://twitter.com/Vaxilart))<br/>
Licensed under the MIT license.
