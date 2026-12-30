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
| toggleMask | `boolean`                                                   | no       | Allow the user to reveal the typed value with the chord in `theme.shortcuts.toggleMask` (default `ctrl+t`). Defaults to `true`; set to `false` to disable both the shortcut and its help line.                          |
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

The chord that reveals the value, as a string (`'ctrl+t'`) or as a `{ name, ctrl, shift }` `KeySpec` (the type `@inquirer/core` exports; a theme slice types it `KeySpec | string`). Defaults to `ctrl+t`; `null` turns the chord and its help line off, the same way `toggleMask: false` does. The help line is drawn from the same chord, so it always shows the key that fires.

```js
password({
  message: 'Password',
  theme: { shortcuts: { toggleMask: 'ctrl+o' } },
});
```

A chord no terminal can send is refused when the prompt starts: `ctrl+i`, `ctrl+j`, `ctrl+m`, `ctrl+h` and `ctrl+space` are the bytes of `tab`, `enter`, `enter`, `backspace` and a NUL byte. A chord on Enter (`enter`, `⏎`) is dropped with its help line — Enter submits first. Configure a chord rather than a plain letter: this is a text prompt, so a plain letter is typed into the value as well (and a chord bound to a printable key, to `tab`, or to one of readline's line-editing chords restores the line, so the value stays what was typed).

### `theme.style.keysHelpTip`

This function customizes the keyboard shortcut help displayed on the line below the prompt. It receives `[['ctrl+t', 'toggle visibility']]` while the value is hidden — the key cell comes from `formatKey()` of the resolved chord. Use it to change the formatting or localize the action, or return `undefined` to hide the help line entirely.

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
