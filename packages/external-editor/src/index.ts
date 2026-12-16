import { spawn, spawnSync } from 'node:child_process';
import {
  mkdtempSync,
  readFileSync,
  rmSync,
  type WriteFileOptions,
  writeFileSync,
} from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import os from 'node:os';
import type { randomUUID as nodeRandomUUID } from 'node:crypto';
import type { detect as chardetDetect } from 'chardet';
import type iconvLite from 'iconv-lite';
import { bestEffortDecode, decodeUtf8, nativeDecode, prefersIconv } from './charset.ts';
import {
  CreateFileError,
  LaunchEditorError,
  ReadFileError,
  RemoveFileError,
} from './errors.ts';
import { parseEditorCommand, type EditorParams } from './parse-editor-command.ts';

type TextDecoders = {
  detect: typeof chardetDetect;
  iconv: typeof iconvLite | undefined;
};

// chardet, iconv-lite, and node:crypto pull ~17 modules + OpenSSL bindings and
// are only needed when an external editor is actually launched. Load them
// lazily so importing @inquirer/editor, @inquirer/prompts, or inquirer stays
// fast. iconv-lite is an optional peer dependency: when it is not installed,
// decodes that need it fall back to TextDecoder best-effort.
let cachedRequire: NodeJS.Require | undefined;
let cachedRandomUUID: typeof nodeRandomUUID | undefined;
let cachedDecoders: TextDecoders | undefined;
let decodersPromise: Promise<TextDecoders> | undefined;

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

function loadDecodersSync(): TextDecoders {
  if (cachedDecoders) return cachedDecoders;
  const require = getRequire();
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion
  const { detect } = require('chardet') as { detect: typeof chardetDetect };
  let iconv: TextDecoders['iconv'];
  try {
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion
    iconv = require('iconv-lite') as typeof iconvLite;
  } catch {
    // Optional peer dependency: not installed.
    iconv = undefined;
  }
  cachedDecoders = { detect, iconv };
  return cachedDecoders;
}

async function loadDecodersAsync(): Promise<TextDecoders> {
  if (cachedDecoders) return cachedDecoders;
  decodersPromise ??= Promise.all([
    import('chardet'),
    import('iconv-lite').catch(() => undefined),
  ]).then(
    ([{ detect }, iconvMod]) => {
      cachedDecoders = { detect, iconv: iconvMod?.default };
      return cachedDecoders;
    },
    (error: unknown) => {
      decodersPromise = undefined;
      throw error;
    },
  );
  return decodersPromise;
}

const strictUtf8Decoder = new TextDecoder('utf-8', { fatal: true });

function isValidUtf8(buffer: Buffer): boolean {
  try {
    strictUtf8Decoder.decode(buffer);
    return true;
  } catch {
    return false;
  }
}

// Scanning a buffer for non-ASCII bytes is ~25 µs per 100 KB, vs ~136 µs to
// 13 ms for chardet's detect(). All-ASCII content is always well-formed
// UTF-8, so it can skip both charset detection and the well-formed check —
// and the chardet/iconv-lite modules entirely.
//
// NUL bytes are excluded: an ASCII-only text encoded in UTF-16/UTF-32 is all
// bytes ≤ 0x7f too (the high bytes are 0x00), and must still go through
// chardet to be detected as UTF-16 rather than decoded as UTF-8 mojibake.
function isAscii(buffer: Buffer): boolean {
  for (let i = 0; i < buffer.length; i++) {
    const byte = buffer[i]!;
    if (byte === 0 || byte > 0x7f) return false;
  }
  return true;
}

function decodeBuffer(buffer: Buffer, { detect, iconv }: TextDecoders): string {
  let encoding: string = detect(buffer) ?? 'utf8';

  // Short UTF-8 texts with a few non-ASCII characters (e.g. "naïve") are
  // sometimes guessed as a single-byte charset, which turns them into mojibake.
  // A buffer that is well-formed UTF-8 is almost certainly UTF-8, so prefer it.
  if (!/^utf/i.test(encoding) && !buffer.includes(0) && isValidUtf8(buffer)) {
    encoding = 'utf8';
  }

  // Node's built-in TextDecoder decodes most encodings byte-identically to
  // iconv-lite, so iconv-lite (an optional peer) is only loaded for the CJK
  // charsets where the two genuinely differ, or when a small-ICU Node build
  // lacks a label.
  if (iconv && prefersIconv(encoding)) {
    if (!iconv.encodingExists(encoding)) {
      // Probably a bad idea, but will at least prevent crashing
      encoding = 'utf8';
    }
    return iconv.decode(buffer, encoding);
  }

  const native = nativeDecode(buffer, encoding);
  if (native !== undefined) return native;

  if (iconv) {
    if (!iconv.encodingExists(encoding)) {
      // Probably a bad idea, but will at least prevent crashing
      encoding = 'utf8';
    }
    return iconv.decode(buffer, encoding);
  }

  // iconv-lite is not installed (optional peer): decode best-effort with
  // TextDecoder, which only differs on vendor extension rows, and fall back
  // to UTF-8 for the labels neither decoder supports (ISO-2022-KR/CN).
  return bestEffortDecode(buffer, encoding) ?? decodeUtf8(buffer);
}

// The ASCII fast path: most edited answers are plain ASCII, and an all-ASCII
// buffer can be decoded directly — skipping chardet, iconv-lite, and the
// well-formed UTF-8 check entirely (ASCII is always well-formed UTF-8).
function decodeTempFileBufferSync(buffer: Buffer): string {
  if (isAscii(buffer)) return buffer.toString('utf8');
  return decodeBuffer(buffer, loadDecodersSync());
}

async function decodeTempFileBufferAsync(buffer: Buffer): Promise<string> {
  if (isAscii(buffer)) return buffer.toString('utf8');
  return decodeBuffer(buffer, await loadDecodersAsync());
}

type StringCallback = (err: Error | undefined, result: string | undefined) => void;

export type FileOptions = {
  prefix?: string;
  postfix?: string;
  mode?: number;
  template?: string;
  dir?: string;
};

/** @deprecated Use FileOptions */
export type IFileOptions = FileOptions;

export { CreateFileError, LaunchEditorError, ReadFileError, RemoveFileError };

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
  private fileOptions: FileOptions = {};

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
      .then(async () => {
        await this.readTemporaryFileAsync();
        return this.text;
      })
      .finally(() => {
        this.cleanup();
      });

    if (callback) {
      promise.then(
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
      const prefix = sanitizeAffix(this.fileOptions.prefix);
      const postfix = sanitizeAffix(this.fileOptions.postfix);
      const filename = `${prefix}${id}${postfix}`;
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
    try {
      const tempFileBuffer = readFileSync(this.tempFile);
      this.text = decodeTempFileBufferSync(tempFileBuffer);
    } catch (readFileError) {
      throw new ReadFileError(readFileError);
    }
  }

  private async readTemporaryFileAsync() {
    try {
      const tempFileBuffer = readFileSync(this.tempFile);
      this.text = await decodeTempFileBufferAsync(tempFileBuffer);
    } catch (readFileError) {
      throw new ReadFileError(readFileError);
    }
  }
}
