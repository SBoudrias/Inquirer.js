import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  unlinkSync,
} from 'node:fs';
import { randomUUID } from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import {
  edit,
  editAsync,
  ExternalEditor,
  CreateFileError,
  InvalidUtf8Error,
  LaunchEditorError,
} from './index.ts';
import { parseEditorCommand } from './parse-editor-command.ts';

const testingInput = 'aAbBcCdDeEfFgG';
const expectedResult = 'aAbBcCdDeE';

describe('main', () => {
  let editor: ExternalEditor;

  beforeEach(() => {
    vi.stubEnv('VISUAL', 'truncate -s 10');
    editor = new ExternalEditor(testingInput);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('convenience function `edit`', () => {
    const text = edit(testingInput);
    expect(text).toBe(expectedResult);
  });

  it('convenience function `editAsync`', async () => {
    const text = await editAsync(testingInput);
    expect(text).toBe(expectedResult);
  });

  it('run() returns correctly', () => {
    const text = editor.run();
    expect(text).toBe(expectedResult);
    expect(editor.lastExitStatus).toBe(0);
  });

  it('runAsync() returns correctly', async () => {
    const text = await editor.runAsync();
    expect(text).toBe(expectedResult);
    expect(editor.lastExitStatus).toBe(0);
  });
});

describe('parseEditorCommand', () => {
  it('simple binary name', () => {
    expect(parseEditorCommand('vim')).toEqual({ bin: 'vim', args: [] });
  });

  it('binary with arguments', () => {
    expect(parseEditorCommand('notepad --test')).toEqual({
      bin: 'notepad',
      args: ['--test'],
    });
  });

  it('path containing spaces and no quotes', () => {
    // Without quotes, splits on the first space
    expect(
      parseEditorCommand(String.raw`C:\Program Files (x86)\Notepad++\notepad++.exe`),
    ).toEqual({
      bin: String.raw`C:\Program`,
      args: ['Files', String.raw`(x86)\Notepad++\notepad++.exe`],
    });
  });

  it('quoted path without arguments', () => {
    expect(
      parseEditorCommand(String.raw`"C:\Program Files (x86)\Notepad++\notepad++.exe"`),
    ).toEqual({
      bin: String.raw`C:\Program Files (x86)\Notepad++\notepad++.exe`,
      args: [],
    });
  });

  it('quoted path with arguments', () => {
    expect(
      parseEditorCommand(
        String.raw`"C:\Program Files (x86)\Notepad++\notepad++.exe" --wait --line 10`,
      ),
    ).toEqual({
      bin: String.raw`C:\Program Files (x86)\Notepad++\notepad++.exe`,
      args: ['--wait', '--line', '10'],
    });
  });

  it('unmatched quote treats rest as binary', () => {
    expect(parseEditorCommand('"unclosed path')).toEqual({
      bin: 'unclosed path',
      args: [],
    });
  });

  it('quoted arguments with spaces', () => {
    expect(parseEditorCommand('vim -c "set filetype=markdown"')).toEqual({
      bin: 'vim',
      args: ['-c', 'set filetype=markdown'],
    });
    expect(
      parseEditorCommand(
        String.raw`"C:\Program Files\Microsoft VS Code\Code.exe" --wait --user-data-dir "C:\My Profile"`,
      ),
    ).toEqual({
      bin: String.raw`C:\Program Files\Microsoft VS Code\Code.exe`,
      args: ['--wait', '--user-data-dir', String.raw`C:\My Profile`],
    });
  });

  it('single quotes and empty quoted arguments', () => {
    expect(parseEditorCommand("emacsclient -c -a ''")).toEqual({
      bin: 'emacsclient',
      args: ['-c', '-a', ''],
    });
    expect(parseEditorCommand("'/opt/My Editor/bin/edit' -w")).toEqual({
      bin: '/opt/My Editor/bin/edit',
      args: ['-w'],
    });
  });

  it('keeps quotes inside a bare word', () => {
    expect(parseEditorCommand(String.raw`C:\Users\O'Brien\vim.exe -n`)).toEqual({
      bin: String.raw`C:\Users\O'Brien\vim.exe`,
      args: ['-n'],
    });
  });

  it('ignores surrounding and repeated whitespace', () => {
    expect(parseEditorCommand(' code\t --wait ')).toEqual({
      bin: 'code',
      args: ['--wait'],
    });
  });
});

describe('editor detection', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('falls back to EDITOR when VISUAL is empty', () => {
    vi.stubEnv('VISUAL', '');
    vi.stubEnv('EDITOR', 'nano');

    expect(new ExternalEditor().editor).toEqual({ bin: 'nano', args: [] });
  });

  it('falls back to the platform default when VISUAL and EDITOR are empty', () => {
    vi.stubEnv('VISUAL', '');
    vi.stubEnv('EDITOR', '');

    expect(new ExternalEditor().editor).toEqual({
      bin: process.platform.startsWith('win') ? 'notepad' : 'vim',
      args: [],
    });
  });
});

describe('invalid exit code', () => {
  let editor: ExternalEditor;

  beforeEach(() => {
    editor = new ExternalEditor(testingInput);
    editor.editor.bin = 'bash';
    editor.editor.args = ['-c', 'exit 1'];
  });

  it('run()', () => {
    editor.run();
    expect(editor.lastExitStatus).toBe(1);
  });

  it('runAsync()', async () => {
    await editor.runAsync();
    expect(editor.lastExitStatus).toBe(1);
  });
});

// Helper: inline node script that writes the received tempFile path to a capture file.
// argv layout when spawned via spawnSync with -e: [node, captureFile, tempFilePath]
const capturePathScript =
  "const fs=require('fs'); fs.writeFileSync(process.argv[1], process.argv[2])";

// Helper: inline node script that captures the stat mode of the tempFile.
// argv layout when spawned via spawnSync with -e: [node, captureFile, tempFilePath]
const captureModeScript =
  "const fs=require('fs'); const s=fs.statSync(process.argv[2]); fs.writeFileSync(process.argv[1], String(s.mode))";

describe('custom options', () => {
  it('prefix', () => {
    const captureFile = path.join(os.tmpdir(), randomUUID());
    const editor = new ExternalEditor('testing', { prefix: 'pre' });
    editor.editor = {
      bin: process.execPath,
      args: ['-e', capturePathScript, captureFile],
    };
    editor.run();
    const usedPath = readFileSync(captureFile, 'utf8');
    unlinkSync(captureFile);
    expect(path.basename(usedPath)).toMatch(/^pre.+$/);
  });

  it('postfix', () => {
    const captureFile = path.join(os.tmpdir(), randomUUID());
    const editor = new ExternalEditor('testing', { postfix: 'end.post' });
    editor.editor = {
      bin: process.execPath,
      args: ['-e', capturePathScript, captureFile],
    };
    editor.run();
    const usedPath = readFileSync(captureFile, 'utf8');
    unlinkSync(captureFile);
    expect(path.basename(usedPath)).toMatch(/.+end\.post$/);
  });

  it('dir', () => {
    const captureFile = path.join(os.tmpdir(), randomUUID());
    const editor = new ExternalEditor('testing', { dir: import.meta.dirname });
    editor.editor = {
      bin: process.execPath,
      args: ['-e', capturePathScript, captureFile],
    };
    editor.run();
    const usedPath = readFileSync(captureFile, 'utf8');
    unlinkSync(captureFile);
    expect(path.dirname(path.dirname(usedPath))).toBe(import.meta.dirname);
  });

  it('mode', () => {
    const captureFile = path.join(os.tmpdir(), randomUUID());
    const editor = new ExternalEditor('testing', { mode: 0o755 });
    editor.editor = {
      bin: process.execPath,
      args: ['-e', captureModeScript, captureFile],
    };
    editor.run();
    const modeStr = readFileSync(captureFile, 'utf8');
    unlinkSync(captureFile);
    const int = Number.parseInt(Number.parseInt(modeStr, 10).toString(8), 10);

    if (process.platform.startsWith('win')) {
      // windows can't set executable bits in chmod so the max is 666
      expect(int).toBe(100666);
    } else {
      expect(int).toBe(100755);
    }
  });

  it('sanitizes prefix and postfix path separators', () => {
    const captureFile = path.join(os.tmpdir(), randomUUID());
    const editor = new ExternalEditor('testing', {
      prefix: '../pre/',
      postfix: '/../post',
    });
    editor.editor = {
      bin: process.execPath,
      args: ['-e', capturePathScript, captureFile],
    };
    editor.run();
    const usedPath = readFileSync(captureFile, 'utf8');
    unlinkSync(captureFile);
    const filename = path.basename(usedPath);
    expect(filename.startsWith('.._pre_')).toBe(true);
    expect(filename.endsWith('_.._post')).toBe(true);
  });

  it('removes the temporary editor directory after reading', () => {
    const captureFile = path.join(os.tmpdir(), randomUUID());
    const editor = new ExternalEditor('testing');
    editor.editor = {
      bin: process.execPath,
      args: ['-e', capturePathScript, captureFile],
    };
    editor.run();
    const usedPath = readFileSync(captureFile, 'utf8');
    unlinkSync(captureFile);
    expect(existsSync(usedPath)).toBe(false);
    expect(existsSync(path.dirname(usedPath))).toBe(false);
  });
});

describe('create file errors', () => {
  const missingDir = () => path.join(os.tmpdir(), randomUUID(), 'missing');

  it('runAsync() rejects with CreateFileError instead of throwing', async () => {
    const editor = new ExternalEditor('testing', { dir: missingDir() });

    await expect(editor.runAsync()).rejects.toBeInstanceOf(CreateFileError);
  });

  it('runAsync() passes CreateFileError to the callback', async () => {
    const callback = vi.fn();
    const editor = new ExternalEditor('testing', { dir: missingDir() });

    await expect(editor.runAsync(callback)).rejects.toBeInstanceOf(CreateFileError);
    expect(callback).toHaveBeenCalledWith(expect.any(CreateFileError), undefined);
  });

  it('removes the temp directory when writing the temp file fails', () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'external-editor-test-'));
    try {
      // A non-string text makes writeFileSync throw after the temp
      // directory has been created.
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion
      const editor = new ExternalEditor(123 as unknown as string, { dir });

      expect(() => editor.run()).toThrow(CreateFileError);
      expect(readdirSync(dir)).toEqual([]);
    } finally {
      rmSync(dir, { force: true, recursive: true });
    }
  });
});

describe('launch errors', () => {
  it('run() throws LaunchEditorError when the editor cannot start', () => {
    const editor = new ExternalEditor('testing');
    editor.editor.bin = `missing-editor-${randomUUID()}`;

    expect(() => editor.run()).toThrow(LaunchEditorError);
  });

  it('runAsync() rejects with LaunchEditorError when the editor cannot start', async () => {
    const editor = new ExternalEditor('testing');
    editor.editor.bin = `missing-editor-${randomUUID()}`;

    await expect(editor.runAsync()).rejects.toBeInstanceOf(LaunchEditorError);
  });
});

// Helper: inline node script that writes hex-encoded content to the tempFile.
// argv layout when spawned via spawnSync with -e: [node, hexData, tempFilePath]
const writeEncodedScript =
  "const fs=require('fs'); fs.writeFileSync(process.argv[2], Buffer.from(process.argv[1], 'hex'))";

describe('charsets', () => {
  it('empty', () => {
    const editor = new ExternalEditor('XXX');
    editor.editor = { bin: process.execPath, args: ['-e', writeEncodedScript, ''] };
    const text = editor.run();
    expect(text).toBe('');
  });

  it('plain ASCII content', () => {
    const testData = 'The quick brown fox jumps over the lazy dog.\nLine 2: 0-9 !@#';
    const hex = Buffer.from(testData, 'utf8').toString('hex');
    const editor = new ExternalEditor('XXX');
    editor.editor = { bin: process.execPath, args: ['-e', writeEncodedScript, hex] };
    const result = editor.run();
    expect(result).toBe(testData);
  });

  it('plain ASCII content (async)', async () => {
    const testData = 'The quick brown fox jumps over the lazy dog.\nLine 2: 0-9 !@#';
    const hex = Buffer.from(testData, 'utf8').toString('hex');
    const editor = new ExternalEditor('XXX');
    editor.editor = { bin: process.execPath, args: ['-e', writeEncodedScript, hex] };
    await expect(editor.runAsync()).resolves.toBe(testData);
  });

  it('utf8', () => {
    const testData = 'काचं शक्नोम्यत्तुम् । नोपहिनस्ति माम् ॥';
    const hex = Buffer.from(testData, 'utf8').toString('hex');
    const editor = new ExternalEditor('XXX');
    editor.editor = { bin: process.execPath, args: ['-e', writeEncodedScript, hex] };
    const result = editor.run();
    expect(result).toBe(testData);
  });

  it('utf8 with a few non-ASCII characters in a short text', () => {
    const testData = 'naïve café';
    const hex = Buffer.from(testData, 'utf8').toString('hex');
    const editor = new ExternalEditor('XXX');
    editor.editor = { bin: process.execPath, args: ['-e', writeEncodedScript, hex] };
    const result = editor.run();
    expect(result).toBe(testData);
  });

  it('utf8 with a BOM', () => {
    // A UTF-8 BOM must not break the decode (it is valid UTF-8).
    const hex = Buffer.concat([
      Buffer.from([0xef, 0xbb, 0xbf]),
      Buffer.from('BOM header', 'utf8'),
    ]).toString('hex');
    const editor = new ExternalEditor('XXX');
    editor.editor = { bin: process.execPath, args: ['-e', writeEncodedScript, hex] };
    const result = editor.run();
    expect(result).toContain('BOM header');
  });

  it('utf8 (async)', async () => {
    const testData = 'काचं शक्नोम्यत्तुम् । नोपहिनस्ति माम् ॥';
    const hex = Buffer.from(testData, 'utf8').toString('hex');
    const editor = new ExternalEditor('XXX');
    editor.editor = { bin: process.execPath, args: ['-e', writeEncodedScript, hex] };
    await expect(editor.runAsync()).resolves.toBe(testData);
  });
});

describe('BOM-marked UTF-16 files', () => {
  it('UTF-16LE with a BOM decodes', () => {
    const testData = 'Hello, UTF-16 world!';
    const hex = Buffer.concat([
      Buffer.from([0xff, 0xfe]),
      Buffer.from(testData, 'utf16le'),
    ]).toString('hex');
    const editor = new ExternalEditor('XXX');
    editor.editor = { bin: process.execPath, args: ['-e', writeEncodedScript, hex] };
    const result = editor.run();
    expect(result).toBe(testData);
  });

  it('UTF-16BE with a BOM decodes', () => {
    // Buffer has no 'utf16be' label, so the big-endian bytes are swapped by
    // hand: "Hi" as 00 48 00 69.
    const hex = Buffer.concat([
      Buffer.from([0xfe, 0xff]),
      Buffer.from('Hi', 'utf16le').swap16(),
    ]).toString('hex');
    const editor = new ExternalEditor('XXX');
    editor.editor = { bin: process.execPath, args: ['-e', writeEncodedScript, hex] };
    const result = editor.run();
    expect(result).toBe('Hi');
  });

  it('UTF-16LE with a BOM decodes non-Latin scripts', () => {
    const testData = 'काचं शक्नोम्यत्तुम् । नोपहिनस्ति माम् ॥';
    const hex = Buffer.concat([
      Buffer.from([0xff, 0xfe]),
      Buffer.from(testData, 'utf16le'),
    ]).toString('hex');
    const editor = new ExternalEditor('XXX');
    editor.editor = { bin: process.execPath, args: ['-e', writeEncodedScript, hex] };
    const result = editor.run();
    expect(result).toBe(testData);
  });

  it('UTF-16LE with a BOM decodes (async)', async () => {
    const testData = 'Hello, UTF-16 world!';
    const hex = Buffer.concat([
      Buffer.from([0xff, 0xfe]),
      Buffer.from(testData, 'utf16le'),
    ]).toString('hex');
    const editor = new ExternalEditor('XXX');
    editor.editor = { bin: process.execPath, args: ['-e', writeEncodedScript, hex] };
    await expect(editor.runAsync()).resolves.toBe(testData);
  });

  it('a UTF-32 BOM is rejected with the clear error', () => {
    // Node has no built-in UTF-32 decoder, so a UTF-32 file cannot be read
    // back — the user gets the save-as-UTF-8 error instead of mojibake.
    // "H" in UTF-32LE is 48 00 00 00, hand-built (Buffer has no utf32 label).
    const hex = Buffer.from([0xff, 0xfe, 0x00, 0x00, 0x48, 0x00, 0x00, 0x00]).toString(
      'hex',
    );
    const editor = new ExternalEditor('XXX');
    editor.editor = { bin: process.execPath, args: ['-e', writeEncodedScript, hex] };
    expect(() => editor.run()).toThrow(InvalidUtf8Error);
  });

  it.each([
    { label: 'UTF-16LE with an odd byte count', bytes: [0xff, 0xfe, 0x41, 0x00, 0x42] },
    { label: 'UTF-16BE with an odd byte count', bytes: [0xfe, 0xff, 0x00, 0x41, 0x00] },
    {
      label: 'UTF-16LE with an unpaired high surrogate',
      bytes: [0xff, 0xfe, 0x00, 0xd8],
    },
    { label: 'UTF-16LE with an unpaired low surrogate', bytes: [0xff, 0xfe, 0x00, 0xdc] },
    {
      label: 'UTF-16LE with a reversed surrogate pair',
      bytes: [0xff, 0xfe, 0x00, 0xdc, 0x00, 0xd8],
    },
    {
      label: 'UTF-16BE with an unpaired high surrogate',
      bytes: [0xfe, 0xff, 0xd8, 0x00],
    },
    { label: 'UTF-16BE with an unpaired low surrogate', bytes: [0xfe, 0xff, 0xdc, 0x00] },
  ])('rejects malformed $label with InvalidUtf8Error', ({ bytes }) => {
    const hex = Buffer.from(bytes).toString('hex');
    const editor = new ExternalEditor('XXX');
    editor.editor = { bin: process.execPath, args: ['-e', writeEncodedScript, hex] };
    expect(() => editor.run()).toThrow(InvalidUtf8Error);
  });

  it('rejects malformed UTF-16 with InvalidUtf8Error (async)', async () => {
    const hex = Buffer.from([0xff, 0xfe, 0x41, 0x00, 0x42]).toString('hex');
    const editor = new ExternalEditor('XXX');
    editor.editor = { bin: process.execPath, args: ['-e', writeEncodedScript, hex] };
    await expect(editor.runAsync()).rejects.toThrow(InvalidUtf8Error);
  });

  it.each([
    { label: 'UTF-16LE', bytes: [0xff, 0xfe, 0x3d, 0xd8, 0x42, 0xde] },
    { label: 'UTF-16BE', bytes: [0xfe, 0xff, 0xd8, 0x3d, 0xde, 0x42] },
  ])('decodes valid $label surrogate pairs', ({ bytes }) => {
    const hex = Buffer.from(bytes).toString('hex');
    const editor = new ExternalEditor('XXX');
    editor.editor = { bin: process.execPath, args: ['-e', writeEncodedScript, hex] };
    expect(editor.run()).toBe('🙂');
  });
});

describe('non-UTF-8 content is rejected', () => {
  it('an invalid UTF-8 byte sequence rejects with a clear error', () => {
    // 0xff is never valid anywhere in UTF-8.
    const hex = Buffer.concat([
      Buffer.from('broken ', 'utf8'),
      Buffer.from([0xff, 0xfe, 0xfd]),
    ]).toString('hex');
    const editor = new ExternalEditor('XXX');
    editor.editor = { bin: process.execPath, args: ['-e', writeEncodedScript, hex] };
    expect(() => editor.run()).toThrow(InvalidUtf8Error);
  });

  it('a legacy single-byte charset is rejected (Latin-1 text)', () => {
    // "naïve" saved by an editor in Latin-1: the ï is 0xef alone, which is
    // a UTF-8 lead byte with no continuation — not well-formed UTF-8.
    const latin1 = Buffer.from(`na${String.fromCharCode(0xef)}ve`, 'latin1');
    const hex = latin1.toString('hex');
    const editor = new ExternalEditor('XXX');
    editor.editor = { bin: process.execPath, args: ['-e', writeEncodedScript, hex] };
    expect(() => editor.run()).toThrow(InvalidUtf8Error);
  });

  it('the error message tells the user to save as UTF-8', () => {
    // 0xff is never valid anywhere in UTF-8, and the buffer must not start
    // with a UTF-16 BOM (which would take the UTF-16 path instead).
    const hex = Buffer.concat([
      Buffer.from('broken ', 'utf8'),
      Buffer.from([0xff, 0xfd]),
    ]).toString('hex');
    const editor = new ExternalEditor('XXX');
    editor.editor = { bin: process.execPath, args: ['-e', writeEncodedScript, hex] };
    expect(() => editor.run()).toThrow(/UTF-8/);
  });
});
