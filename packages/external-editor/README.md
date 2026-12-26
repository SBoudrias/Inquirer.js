# `@inquirer/external-editor`

A Node.js module to edit a string with the user's preferred text editor using $VISUAL or $EDITOR.

> [!NOTE]
> This package is a replacement for the unmaintained `external-editor`. It includes security fixes.

# Installation

<table>
<tr>
  <th>yarn</th>
  <th>pnpm</th>
</tr>
<tr>
<td>

```sh
yarn add @inquirer/external-editor
```

</td>
<td>

```sh
pnpm add @inquirer/external-editor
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
bun add @inquirer/external-editor
```

</td>
<td>

```sh
deno add npm:@inquirer/external-editor
```

</td>
</tr>
<tr>
<th colSpan="2">npm</th>
</tr>
<tr>
<td colSpan="2">

```sh
npm install @inquirer/external-editor
```

</td>
</tr>
</table>

## Usage

A simple example using the `edit` function

```ts
import { edit } from '@inquirer/external-editor';

const data = edit('\n\n# Please write your text above');
console.log(data);
```

Example relying on the class construct

```ts
import {
  ExternalEditor,
  CreateFileError,
  ReadFileError,
  RemoveFileError,
  LaunchEditorError,
} from '@inquirer/external-editor';

try {
  const editor = new ExternalEditor();
  const text = editor.run();

  if (editor.lastExitStatus !== 0) {
    console.log('The editor exited with a non-zero code');
  }

  // Do things with the text
} catch (err) {
  if (err instanceof CreateFileError) {
    console.log('Failed to create the temporary file');
  } else if (err instanceof ReadFileError) {
    console.log('Failed to read the temporary file');
  } else if (err instanceof LaunchEditorError) {
    console.log('Failed to launch your editor');
  } else if (err instanceof RemoveFileError) {
    console.log('Failed to remove the temporary file');
  } else {
    throw err;
  }
}
```

### Editor command format

`$VISUAL` and `$EDITOR` are split into the editor executable and its arguments
on whitespace. Wrap a path or an argument in double or single quotes to keep
its spaces, or to pass an empty argument:

```sh
VISUAL='vim -c "set filetype=markdown"'
EDITOR="emacsclient -c -a ''"
```

Quotes are only special at the start of a word, and backslashes are kept as
typed, so Windows paths need no escaping.

### File encoding

The edited file must be saved as UTF-8 — that is the contract. As a best effort when the editor produced another format, a file starting with a UTF-16 byte-order mark is still decoded, but that help is not guaranteed for future releases. Anything else that is not well-formed UTF-8 fails with an `InvalidUtf8Error` telling the user to re-save as UTF-8, instead of silently returning mojibake. Configure your editor to write UTF-8 — for example `vim` writes UTF-8 by default, and in VS Code check the `files.encoding` setting.

### Windows editor commands

On Windows, prefer setting `$VISUAL` or `$EDITOR` to the editor executable
rather than a `.cmd` or `.bat` shim. This package launches the editor directly
instead of through a shell so editor arguments and temporary file paths are not
interpreted as shell commands.

For example, use `Code.exe` with `--wait` instead of `code.cmd`:

```powershell
setx VISUAL '"C:\Program Files\Microsoft VS Code\Code.exe" --wait'
```

#### API

**Convenience Functions**

- `edit(text, config)`
  - `text` (string) _Optional_ Defaults to empty string
  - `config` (Config) _Optional_ Options for temporary file creation
  - **Returns** (string) The contents of the file
  - Could throw `CreateFileError`, `ReadFileError`, or `LaunchEditorError`, or `RemoveFileError`
- `editAsync(text, callback, config)`
  - `text` (string) _Optional_ Defaults to empty string
  - `callback` (function (error?, text?))
    - `error` could be of type `CreateFileError`, `ReadFileError`, `LaunchEditorError`, or `RemoveFileError`
    - `text` (string) The contents of the file
  - `config` (Config) _Optional_ Options for temporary file creation

**Errors**

- `CreateFileError` Error thrown if the temporary file could not be created.
- `ReadFileError` Error thrown if the temporary file could not be read.
- `InvalidUtf8Error` Error thrown if the edited file is not valid UTF-8 (saved by the editor in another encoding).
- `RemoveFileError` Error thrown if the temporary file could not be removed during cleanup.
- `LaunchEditorError` Error thrown if the editor could not be launched.

**External Editor Public Methods**

- `new ExternalEditor(text, config)`
  - `text` (string) _Optional_ Defaults to empty string
  - `config` (Config) _Optional_ Options for temporary file creation
  - Could throw `CreateFileError`
- `run()` Launches the editor.
  - **Returns** (string) The contents of the file
  - Could throw `LaunchEditorError` or `ReadFileError`
- `runAsync(callback)` Launches the editor in an async way
  - `callback` (function (error?, text?))
    - `error` could be of type `ReadFileError` or `LaunchEditorError`
    - `text` (string) The contents of the file

**External Editor Public Properties**

- `editor.bin` (string) The editor determined from the environment.
- `editor.args` (array) Default arguments for the bin
- `lastExitStatus` (number) The last exit code emitted from the editor.

**Config Options**

- `prefix` (string) _Optional_ A prefix for the file name.
- `postfix` (string) _Optional_ A postfix for the file name. Useful if you want to provide an extension.
- `template` (string) _Optional_ A template for the file name, where each `XXXXXX` is replaced by a random id (e.g. `commit-XXXXXX.md`). When set, `prefix` and `postfix` are ignored, and a template without `XXXXXX` is used as-is. Characters outside `[a-zA-Z0-9_.-]` become `_`, as for `prefix` and `postfix`.
- `mode` (number) _Optional_ Which mode to create the file with. e.g. 644
- `dir` (string) _Optional_ Which path to store the file.

## Why Synchronous?

Everything is synchronous to make sure the editor has complete control of the stdin and stdout. Testing has shown
async launching of the editor can lead to issues when using readline or other packages which try to read from stdin or
write to stdout. Seeing as this will be used in an interactive CLI environment, I made the decision to force the package
to be synchronous. If you know a reliable way to force all stdin and stdout to be limited only to the child_process,
please submit a PR.

If async is really needed, you can use `editAsync` or `runAsync`. If you are using readline or have anything else
listening to the stdin or you write to stdout, you will most likely have problem, so make sure to remove any other
listeners on stdin, stdout, or stderr.

## Demo

[![asciicast](https://asciinema.org/a/a1qh9lypbe65mj0ivfuoslz2s.png)](https://asciinema.org/a/a1qh9lypbe65mj0ivfuoslz2s)

# License

Copyright (c) 2025 Simon Boudrias (twitter: [@vaxilart](https://twitter.com/Vaxilart))<br/>
Licensed under the MIT license.
