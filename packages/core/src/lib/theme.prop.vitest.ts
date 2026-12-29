import { stripVTControlCharacters, styleText } from 'node:util';
import { expect } from 'vitest';
import { fc, test } from '@fast-check/vitest';
import { defaultTheme } from './theme.ts';

// The main line of a prompt is built from named parts (prefix, message,
// default, answer), each already styled by the prompt's theme. The default
// `statusLine` drops the parts that carry nothing: which parts those are is a
// question about the text the user reads, not about the bytes a styling adds.
// The generators below really produce escape sequences — `fc.string()` defaults
// to `unit: 'grapheme-ascii'` in fast-check 5, so it never emits one.

// A style wrapper a part can carry: the SGR pairs `styleText` emits (nothing
// at all under vitest, where stdout is not a TTY, hence `validateStream`), a
// 256-color and a truecolor pair, and an OSC-8 link. Never random escape soup:
// a prompt has to render it.
const styleArb = fc.constantFrom<(text: string) => string>(
  (text) => styleText('bold', text, { validateStream: false }),
  (text) => styleText('cyan', text, { validateStream: false }),
  (text) => `\u001b[38;5;154m${text}\u001b[39m`,
  (text) => `\u001b[38;2;255;0;0m${text}\u001b[39m`,
  (text) => `\u001b]8;;https://example.com\u001b\\${text}\u001b]8;;\u001b\\`,
);

// A part a prompt could hand over: missing, empty, plain or styled. An empty
// part is left unstyled by the generator: a styled-empty one has its own
// property below, where it stands for the answer slot.
const textArb = fc.string({
  unit: fc.constantFrom(...'abcdeino '.split(''), '\u0301', '\u0323'),
  maxLength: 6,
});
const partArb = fc
  .tuple(textArb, styleArb, fc.boolean())
  .map(([text, style, styled]) => (styled && text !== '' ? style(text) : text));

const partsArb = fc.tuple(
  fc.option(partArb, { nil: undefined }),
  fc.option(partArb, { nil: undefined }),
  fc.option(partArb, { nil: undefined }),
  fc.option(partArb, { nil: undefined }),
);

test.prop([partsArb])(
  'the default status line joins the parts that carry visible text',
  ([prefix, message, defaultValue, answer]) => {
    const parts = { prefix, message, defaultValue, answer };
    // The plain line the parts spell out: the parts with visible text, joined
    // by a single space. Styling changes nothing about which parts appear.
    const visible = [prefix, message, defaultValue, answer]
      .map((part) => stripVTControlCharacters(part ?? ''))
      .filter((part) => part.length > 0);
    // An answer part with no visible text still keeps the separator space the
    // cursor sits in, as long as the line shows something before it.
    const emptyAnswer =
      answer !== undefined && stripVTControlCharacters(answer).length === 0;
    const expected =
      emptyAnswer && visible.length > 0 ? `${visible.join(' ')} ` : visible.join(' ');

    const line = defaultTheme.style.statusLine(parts);
    expect(stripVTControlCharacters(line)).toBe(expected);
  },
);

// An answer styled around an empty string: `styleText('cyan', '')`, which an
// empty answer goes through, is escape codes around nothing. The default
// `statusLine` leaves the codes out, but the part still claims the separator
// space the cursor sits in.
const styledEmptyArb = styleArb.map((style) => style(''));
test.prop([partsArb, styledEmptyArb])(
  'an answer styled around an empty string keeps the slot, not its styling',
  ([prefix, message, defaultValue], styledEmpty) => {
    const parts = { prefix, message, defaultValue, answer: styledEmpty };
    const visible = [prefix, message, defaultValue]
      .map((part) => stripVTControlCharacters(part ?? ''))
      .filter((part) => part.length > 0);
    const expected = visible.length > 0 ? `${visible.join(' ')} ` : '';

    const line = defaultTheme.style.statusLine(parts);
    expect(stripVTControlCharacters(line)).toBe(expected);
    expect(line).not.toContain(styledEmpty);
  },
);
