import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import type { WriteFileOptions } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import os from 'node:os';
import type { randomUUID as nodeRandomUUID } from 'node:crypto';
import {
  CreateFileError,
  InvalidUtf8Error,
  LaunchEditorError,
  ReadFileError,
  RemoveFileError,
} from './errors.ts';
import { parseEditorCommand } from './parse-editor-command.ts';
import type { EditorParams } from './parse-editor-command.ts';

// node:crypto pulls ~17 modules + OpenSSL bindings and is only needed when an
// external editor is actually launched. Load it lazily so importing
// @inquirer/editor, @inquirer/prompts, or inquirer stays fast.
let cachedRequire: NodeJS.Require | undefined;
let cachedRandomUUID: typeof nodeRandomUUID | undefined;

function getRequire(): NodeJS.Require {
  return (cachedRequire ??= createRequire(import.meta.url));
}

function getRandomUUID(): string {
  if (!cachedRandomUUID) {
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion
    const cryptoMod = getRequire()('node:crypto') as {
      randomUUID: typeof nodeRandomUUID;
    };
    cachedRandomUUID = cryptoMod.randomUUID;
  }
  return cachedRandomUUID();
}

const strictUtf8Decoder = new TextDecoder('utf-8', { fatal: true });
const utf16leDecoder = new TextDecoder('utf-16le');
const utf16beDecoder = new TextDecoder('utf-16be');

// Decoding treats the edited file as UTF-8. A leading byte-order mark is the
// one non-heuristic signal honored before that: a BOM'd UTF-16 file decodes
// through Node's built-in TextDecoder, so an editor save in UTF-16 still
// round-trips. Everything else — a buffer that is not well-formed UTF-8
// (another charset, or BOM-less UTF-16) — is rejected with a clear error
// instead of being silently decoded into mojibake: editors must save the
// file as UTF-8.
function decodeTempFileBuffer(buffer: Buffer): string {
  if (buffer[0] === 0xff && buffer[1] === 0xfe) {
    // FF FE 00 00 is a UTF-32LE BOM. Node has no built-in UTF-32 decoder,
    // and decoding those bytes as UTF-16LE would be mojibake — reject.
    if (buffer[2] === 0 && buffer[3] === 0) throw new InvalidUtf8Error();
    return utf16leDecoder.decode(buffer);
  }
  if (buffer[0] === 0xfe && buffer[1] === 0xff) {
    return utf16beDecoder.decode(buffer);
  }
  // NUL bytes get the same rejection: a UTF-8 answer never contains one, and
  // a NUL marks binary content or a BOM-less UTF-16/UTF-32 text (whose ASCII
  // letters otherwise decode to interleaved NULs rather than throwing).
  if (buffer.includes(0)) throw new InvalidUtf8Error();
  try {
    return strictUtf8Decoder.decode(buffer);
  } catch {
    throw new InvalidUtf8Error();
  }
}

type StringCallback = (err: Error | undefined, result: string | undefined) => void;

export type FileOptions = {
  prefix?: string;
  postfix?: string;
  mode?: number;
  /**
   * File name template, where each `XXXXXX` is replaced by a random id
   * (e.g. `commit-XXXXXX.md`). When set, `prefix` and `postfix` are ignored;
   * a template without `XXXXXX` is used as-is.
   */
  template?: string;
  dir?: string;
};

/** @deprecated Use FileOptions */
export type IFileOptions = FileOptions;

export {
  CreateFileError,
  InvalidUtf8Error,
  LaunchEditorError,
  ReadFileError,
  RemoveFileError,
};

export function edit(text = '', fileOptions?: FileOptions): string {
  return new ExternalEditor(text, fileOptions).run();
}

type EditAsync = {
  /** @deprecated Use editAsync(text, options) returning a Promise instead */
  (text: string, callback: StringCallback, fileOptions?: FileOptions): Promise<string>;
  (text?: string, fileOptions?: FileOptions): Promise<string>;
};

export const editAsync: EditAsync = (
  text?: string,
  callbackOrOptions?: StringCallback | FileOptions,
  fileOptions?: FileOptions,
): Promise<string> => {
  const callback =
    typeof callbackOrOptions === 'function' ? callbackOrOptions : undefined;
  const options =
    typeof callbackOrOptions === 'function' ? fileOptions : callbackOrOptions;

  return new ExternalEditor(text, options).runAsync(callback);
};

function sanitizeAffix(affix?: string): string {
  if (!affix) return '';
  return affix.replaceAll(/[^a-zA-Z0-9_.-]/g, '_');
}

export class ExternalEditor {
  public editor!: EditorParams;
  public lastExitStatus = 0;

  private text = '';
  private tempFile = '';
  private tempDir = '';
  private readonly fileOptions: FileOptions = {};

  constructor(text = '', fileOptions: FileOptions = {}) {
    this.text = text;
    this.fileOptions = fileOptions;

    this.editor = parseEditorCommand(
      process.env['VISUAL'] ||
        process.env['EDITOR'] ||
        (process.platform.startsWith('win') ? 'notepad' : 'vim'),
    );
  }

  public run(): string {
    this.createTempFile();
    try {
      try {
        const editorProcess = spawnSync(this.editor.bin, this.editorArgs(), {
          shell: false,
          stdio: 'inherit',
        });
        if (editorProcess.error) {
          throw editorProcess.error;
        }
        this.lastExitStatus = editorProcess.status ?? 0;
      } catch (launchError) {
        throw new LaunchEditorError(launchError);
      }
      this.readTemporaryFile();
      return this.text;
    } finally {
      this.cleanup();
    }
  }

  public runAsync(callback?: StringCallback): Promise<string> {
    const promise = new Promise<void>((resolve, reject) => {
      try {
        this.createTempFile();
      } catch (createFileError) {
        // Report creation failures through the promise (and the callback
        // below) instead of throwing synchronously, so callers only have
        // one error channel to handle.
        reject(
          createFileError instanceof Error
            ? createFileError
            : new Error(String(createFileError)),
        );
        return;
      }

      try {
        const editorProcess = spawn(this.editor.bin, this.editorArgs(), {
          shell: false,
          stdio: 'inherit',
        });
        editorProcess.once('error', (launchError) => {
          reject(new LaunchEditorError(launchError));
        });
        editorProcess.once('exit', (code: number | null) => {
          this.lastExitStatus = code ?? 0;
          resolve();
        });
      } catch (launchError) {
        reject(new LaunchEditorError(launchError));
      }
    })
      .then(() => {
        this.readTemporaryFile();
        return this.text;
      })
      .finally(() => {
        this.cleanup();
      });

    if (callback) {
      void promise.then(
        (text) => callback(undefined, text),
        (error: unknown) =>
          callback(error instanceof Error ? error : new Error(String(error)), undefined),
      );
    }

    return promise;
  }

  private cleanup(): void {
    if (!this.tempDir) return;
    try {
      rmSync(this.tempDir, { force: true, recursive: true });
      this.tempFile = '';
      this.tempDir = '';
    } catch (removeFileError) {
      throw new RemoveFileError(removeFileError);
    }
  }

  private createTempFile() {
    try {
      const baseDir = path.resolve(this.fileOptions.dir ?? os.tmpdir());
      this.tempDir = mkdtempSync(path.join(baseDir, 'inquirer-editor-'));
      const id = getRandomUUID();
      // A template names the whole file: `XXXXXX` stands for the random id,
      // and `prefix`/`postfix` do not apply. Like them, it is sanitized so
      // path separators in it cannot escape the temporary directory.
      const { template } = this.fileOptions;
      const filename = template
        ? sanitizeAffix(template).replaceAll('XXXXXX', id)
        : `${sanitizeAffix(this.fileOptions.prefix)}${id}${sanitizeAffix(this.fileOptions.postfix)}`;
      this.tempFile = path.join(this.tempDir, filename);
      const opt: WriteFileOptions = { encoding: 'utf8', flag: 'wx' };
      if (Object.hasOwn(this.fileOptions, 'mode')) {
        opt.mode = this.fileOptions.mode;
      }
      writeFileSync(this.tempFile, this.text, opt);
    } catch (createFileError) {
      // The temp directory may already exist when writing the file fails.
      // Remove it so a failed run does not leak an empty directory, and
      // keep the creation error if that removal also fails.
      if (this.tempDir) {
        try {
          rmSync(this.tempDir, { force: true, recursive: true });
        } catch {
          // Nothing useful to add to the creation error below.
        }
        this.tempFile = '';
        this.tempDir = '';
      }
      throw new CreateFileError(createFileError);
    }
  }

  private editorArgs(): string[] {
    return [...this.editor.args, this.tempFile];
  }

  private readTemporaryFile() {
    // Decoding errors (InvalidUtf8Error) carry their own actionable message,
    // so only filesystem failures get wrapped in ReadFileError.
    let tempFileBuffer: Buffer;
    try {
      tempFileBuffer = readFileSync(this.tempFile);
    } catch (readFileError) {
      throw new ReadFileError(readFileError);
    }
    this.text = decodeTempFileBuffer(tempFileBuffer);
  }
}
