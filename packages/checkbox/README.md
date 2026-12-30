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
| shortcuts | [See Shortcuts](#Shortcuts)             | no       | Customize shortcut keys for `all` and `invert`. Wins over `theme.shortcuts`.                                                                                                                          |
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

With `vim`, `j` and `k` move through the list unless a shortcut claims one of those keys. The vim motion matches the letter's name on its own, whatever ctrl and shift say, so a shortcut on any chord of `j` or `k` (`j`, `K`, `ctrl+k`) turns vim off for the prompt: the shortcut works, and the arrow keys (plus `ctrl+n`/`ctrl+p` with `emacs`) still move. The same rule applies to `emacs`' `ctrl+p`/`ctrl+n` (on either shift): a shortcut on `ctrl+n` or `ctrl+P` turns emacs off for the prompt instead of silently losing to navigation.

## Shortcuts

You can customize the shortcut keys for `all` and `invert`, or disable them by setting them to `null`. The per-call `shortcuts` option wins over `theme.shortcuts`, whose defaults are `all: 'a'` and `invert: 'i'`.

```ts
type Shortcuts = {
  all?: KeySpec | string | null; // default: 'a'
  invert?: KeySpec | string | null; // default: 'i'
};
```

A shortcut is either the string a user writes, or its object form (`{ name, ctrl, shift }`, the type `@inquirer/core` exports):

```ts
checkbox({ message: 'Select', choices, shortcuts: { all: 'ctrl+a', invert: null } });
checkbox({ message: 'Select', choices, theme: { shortcuts: { invert: 'ctrl+t' } } });
```

| String             | Matches                  | Note                                        |
| ------------------ | ------------------------ | ------------------------------------------- |
| `a`                | `a`, `A`                 | never `ctrl+a`                              |
| `A`                | `A`                      | readline folds shift into the letter        |
| `ctrl+a`           | `ctrl+a`, `ctrl+shift+a` | `control+` works too                        |
| `shift+tab`        | `shift+tab`              | chords combine: `ctrl+shift+a`              |
| `enter`, `⏎`       | Enter                    | `return` arrives instead of `enter` on `\r` |
| `space`, `up`, `↑` | that key                 | the glyphs the help line prints             |

The help line is drawn from the same table, so it always shows the key that fires:

```
↑↓ navigate • space select • ctrl+a all • i invert • ⏎ submit
```

Five chords can never fire: the terminal sends another key's byte for them, and the prompt refuses them when it starts.

| Chord        | What readline reports instead     |
| ------------ | --------------------------------- |
| `ctrl+i`     | `tab`                             |
| `ctrl+j`     | Enter                             |
| `ctrl+m`     | Enter                             |
| `ctrl+h`     | `backspace`                       |
| `ctrl+space` | a NUL byte, reported as `ctrl+\`` |

Two rules keep the table honest, both checked when the prompt starts:

- **Two shortcuts that fire on the same keypress** are a configuration error — the same string twice, or two that overlap like `a` and `A` (a letter written without shift also fires on the shifted one). The prompt rejects with a `ValidationError` naming both actions.
- **A shortcut on one of the prompt's own keys** (`space`, `enter`, the arrows) never runs — the built-in wins. It is dropped from the table and from the help line, so the line never promises a key that does nothing.

readline keeps its own line-editing chords (`ctrl+a`, `ctrl+e`, `ctrl+k`, `ctrl+u`, `ctrl+w`, `ctrl+b`, `ctrl+f`, `ctrl+d`, `ctrl+y`, `ctrl+l`); the checkbox prompt clears its line after each keypress, so they do nothing else.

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

The keys the `all` and `invert` shortcuts listen to, as strings or as `{ name, ctrl, shift }` specs; `null` turns one off. `config.shortcuts` overrides this slice for a single call, and the help line is drawn from the same table, so it shows the key that actually fires.

```js
checkbox({
  message: 'Select',
  choices,
  theme: { shortcuts: { all: 'ctrl+a', invert: null } },
});
```

A shortcut the prompt's own keys shadow is dropped with its help line, and a chord no terminal can send (`ctrl+i`, `ctrl+j`, `ctrl+m`, `ctrl+h`, `ctrl+space`) is refused — see [Shortcuts](#Shortcuts).

### `theme.style.keysHelpTip`

This function allows you to customize the keyboard shortcuts help tip displayed below the prompt. It receives an array of key-action pairs and should return a formatted string. You can also hook here to localize the labels to different languages. The key cells come from `formatKey()` — the same string a user writes in `shortcuts` or `theme.shortcuts`.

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
