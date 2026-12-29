import { writeFileSync } from 'node:fs';
import { beforeEach, expect, vi } from 'vitest';
import { fc, test } from '@fast-check/vitest';
import { InvalidUtf8Error } from './errors.ts';
import { ExternalEditor } from './index.ts';
import { parseEditorCommand } from './parse-editor-command.ts';

// The spawned editor is the one part of the file codec that is not ours: it is
// replaced by a fake one that leaves bytes in the temp file it is handed, so
// the real write-then-read round trip runs against a real temp file without
// starting a process.
const { spawnSyncMock } = vi.hoisted(() => ({ spawnSyncMock: vi.fn() }));

vi.mock('node:child_process', () => ({
  spawn: vi.fn(),
  spawnSync: spawnSyncMock,
}));

/** What the fake editor saves to the file it was given. */
let save: ((file: string) => void) | undefined;

beforeEach(() => {
  save = undefined;
  spawnSyncMock.mockReset();
  spawnSyncMock.mockImplementation((_bin: string, args: string[]) => {
    // The temp file path is the last argument the editor is launched with.
    save?.(args.at(-1)!);
    return { status: 0 };
  });
});

// Write `text` to the editor's temp file, let the fake editor save `edit` to
// it, and report the text the editor handed back.
function edit(text: string, edit?: (file: string) => void): string {
  save = edit;
  return new ExternalEditor(text).run();
}

// --- the words of $VISUAL / $EDITOR ---------------------------------------

// A word of an editor command: short text that may hold spaces or tabs (the
// reason a word has to be quoted at all), and at most one kind of quote — a
// word holding both could not be quoted back into a single word.
const word = fc
  .string({
    unit: fc.constantFrom('a', 'vim', '-c', ' ', '\t', '"', "'", 'é', '🙂'),
    maxLength: 6,
  })
  .filter((text) => !(text.includes('"') && text.includes("'")));

// Quote a word the way a user writes it on the command line.
function quote(text: string): string {
  return text.includes('"') ? `'${text}'` : `"${text}"`;
}

// Whitespace between words: users type runs of spaces and tabs.
const separator = fc.constantFrom(' ', '  ', '\t', ' \t ');

test.prop([word, fc.array(word, { maxLength: 5 }), separator], { numRuns: 60 })(
  'a quoted editor command parses back into the same words',
  (bin, args, separator) => {
    const command = [bin, ...args].map(quote).join(separator);

    expect(parseEditorCommand(command)).toEqual({ bin, args });
  },
);

// --- the bytes of the edited file -----------------------------------------

// What a user may type in the editor: any text at all — accents, CJK, astral
// emoji, combining marks — plus the short realistic pieces chardet once read
// as Latin-1 ("naïve" → "naÃ¯ve", #2540). A NUL byte and a leading BOM are
// left out: a NUL marks binary or BOM-less UTF-16 content, and a leading BOM
// is a mark telling the encoding, not text — both are handled on their own.
const writtenPieces = ['naïve', 'café', 'काचं', '日本語', '🙂', 'e\u0301', 'a', '-', '\n'];

const editedText = fc
  .oneof(
    fc.string({ unit: 'binary', maxLength: 12 }),
    fc
      .array(fc.constantFrom(...writtenPieces), { maxLength: 6 })
      .map((pieces) => pieces.join('')),
  )
  .filter((text) => !text.includes('\u0000') && !text.startsWith('\uFEFF'));

test.prop([editedText], { numRuns: 60 })(
  'text written to the temp file reads back unchanged',
  (text) => {
    expect(edit(text)).toBe(text);
  },
);

// The decode contract, modelled from the byte grammar of UTF-8 rather than by
// asking a decoder: a temp file is read as UTF-8 only when its bytes are
// well-formed UTF-8 and hold no NUL byte; anything else is refused with
// InvalidUtf8Error instead of being decoded into mojibake (#2543).
function isWellFormedUtf8(file: Uint8Array): boolean {
  const isTrail = (byte: number) => byte >= 0x80 && byte <= 0xbf;
  let index = 0;

  while (index < file.length) {
    const byte = file[index]!;
    if (byte <= 0x7f) {
      index += 1;
      continue;
    }

    let trailing: number;
    let firstLow = 0x80;
    let firstHigh = 0xbf;
    if (byte >= 0xc2 && byte <= 0xdf) {
      trailing = 1;
    } else if (byte >= 0xe0 && byte <= 0xef) {
      trailing = 2;
      // E0 80..9F would be an overlong encoding, ED A0..BF a surrogate.
      if (byte === 0xe0) firstLow = 0xa0;
      if (byte === 0xed) firstHigh = 0x9f;
    } else if (byte >= 0xf0 && byte <= 0xf4) {
      trailing = 3;
      // F0 80..8F would be overlong, F4 90..BF is past U+10FFFF.
      if (byte === 0xf0) firstLow = 0x90;
      if (byte === 0xf4) firstHigh = 0x8f;
    } else {
      return false;
    }

    const first = file[index + 1];
    if (first === undefined || first < firstLow || first > firstHigh) return false;
    for (let rest = 1; rest < trailing; rest += 1) {
      const next = file[index + 1 + rest];
      if (next === undefined || !isTrail(next)) return false;
    }

    index += trailing + 1;
  }

  return true;
}

// A UTF-16 byte-order mark states its encoding and the file is decoded as
// UTF-16; every other file is read as UTF-8 or refused.
function hasUtf16Bom(file: Uint8Array): boolean {
  return (file[0] === 0xff && file[1] === 0xfe) || (file[0] === 0xfe && file[1] === 0xff);
}

// A NUL byte dropped into otherwise well-formed UTF-8: random bytes are
// almost never valid UTF-8 that holds a NUL, so without this branch the NUL
// rule would have no counterexample of its own.
const nulInUtf8 = fc
  .tuple(
    fc
      .string({ unit: 'binary', maxLength: 6 })
      .filter((text) => !text.includes('\u0000')),
    fc.nat(),
  )
  .map(([text, at]) => {
    const encoded = Buffer.from(text, 'utf8');
    const position = at % (encoded.length + 1);
    return Buffer.concat([
      encoded.subarray(0, position),
      Buffer.from([0]),
      encoded.subarray(position),
    ]);
  });

test.prop([fc.oneof(fc.uint8Array({ maxLength: 8 }), nulInUtf8)], { numRuns: 60 })(
  'bytes that are not UTF-8 text throw InvalidUtf8Error instead of decoding to mojibake',
  (bytes) => {
    const file = Buffer.from(bytes);
    fc.pre(!hasUtf16Bom(file));
    fc.pre(!isWellFormedUtf8(file) || file.includes(0));

    expect(() => edit('x', (path) => writeFileSync(path, file))).toThrow(
      InvalidUtf8Error,
    );
  },
);
