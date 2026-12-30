# `@inquirer/password`

Interactive password input component for command line interfaces. Supports input validation and masked or transparent modes.

![Password prompt](https://cdn.rawgit.com/SBoudrias/Inquirer.js/28ae8337ba51d93e359ef4f7ee24e79b69898962/assets/screenshots/password.svg)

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
yarn add @inquirer/password
```

</td>
<td>

```sh
pnpm add @inquirer/password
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
bun add @inquirer/password
```

</td>
<td>

```sh
deno add npm:@inquirer/password
```

</td>
</tr>
<tr>
<th colSpan="2">npm</th>
</tr>
<tr>
<td colSpan="2">

```sh
npm install @inquirer/password
```

</td>
</tr>
</table>

On Deno, prompts detect the terminal's unicode and color support from the environment, so run your script with `--allow-env`.

# Usage

```js
import { password } from '@inquirer/prompts';
// Or
// import password from '@inquirer/password';

const answer = await password({ message: 'Enter your name' });
```

## Options

| Property   | Type                                                        | Required | Description                                                                                                                                                                                                             |
| ---------- | ----------------------------------------------------------- | -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| message    | `string`                                                    | yes      | The question to ask                                                                                                                                                                                                     |
| mask       | `boolean \| string`                                         | no       | Show a `*` mask over the input, use a custom mask character, or keep it transparent.                                                                                                                                    |
| toggleMask | `boolean`                                                   | no       | Allow the user to reveal the typed value with a shortcut (`ctrl+t`, set by `theme.shortcuts.toggleMask`). Defaults to `true`; set to `false` to disable both the shortcut and its help line.                            |
| validate   | `string => boolean \| string \| Promise<boolean \| string>` | no       | On submit, validate the filtered answered content. When returning a string, it'll be used as the error message displayed to the user. Note: returning a rejected promise, we'll assume a code error happened and crash. |
| theme      | [See Theming](#Theming)                                     | no       | Customize look of the prompt.                                                                                                                                                                                           |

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
    help: (text: string) => string;
    maskedText: string;
    keysHelpTip: (keys: [key: string, action: string][]) => string | undefined;
  };
  shortcuts: {
    toggleMask: KeySpec | string | null;
  };
};
```

`maskedText` is the inline tip shown when `mask` is off and the value is hidden (default: `[input is masked]`).

### `theme.shortcuts.toggleMask`

The key that reveals or hides the typed value, `ctrl+t` by default. It is written as a string (`'ctrl+o'`) or as a `KeySpec` object (`{ name: 'o', ctrl: true }`), the type exported by `@inquirer/core`; see [Matching keypresses](https://github.com/SBoudrias/Inquirer.js/tree/main/packages/core#matching-keypresses) for the full syntax. `null` disables the shortcut and its help line, like `toggleMask: false`. The help line shows the configured key.

```js
await password({
  message: 'Password',
  theme: { shortcuts: { toggleMask: 'ctrl+o' } },
});
```

Pick a chord rather than a plain letter: this prompt takes text input, so the user can't type a letter that toggles the mask. The prompt checks the key when it starts:

- `ctrl+i`, `ctrl+j`, `ctrl+m`, `ctrl+h` and `ctrl+space` are rejected with a `ValidationError`: terminals send them as `tab`, Enter, Enter, `backspace` and a NUL byte, so they can never fire.
- A shortcut on Enter is ignored, and left out of the help line: Enter submits the answer. `ctrl+enter` is free to use.

Pressing the shortcut never changes the typed value, even when it is a key readline would otherwise type or edit with (a letter, `tab`, `ctrl+u`, `ctrl+w`).

### `theme.style.keysHelpTip`

This function customizes the keyboard shortcut help displayed on the line below the prompt. It receives `[['ctrl+t', 'toggle visibility']]` while the value is hidden, with the key written the way `theme.shortcuts.toggleMask` takes it. Use it to change the formatting or localize the action, or return `undefined` to hide the help line entirely.

```js
theme: {
  style: {
    keysHelpTip: (keys) =>
      keys.map(([key, action]) => `${key}: ${action}`).join(' | '),
  },
}
```

# License

Copyright (c) 2023 Simon Boudrias (twitter: [@vaxilart](https://twitter.com/Vaxilart))<br/>
Licensed under the MIT license.
