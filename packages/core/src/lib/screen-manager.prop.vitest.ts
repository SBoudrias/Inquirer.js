import { stripVTControlCharacters, styleText } from 'node:util';
import stringWidth from 'fast-string-width';
import { expect } from 'vitest';
import { fc, test } from '@fast-check/vitest';
import { cursorTo } from '@inquirer/ansi';
import { render } from '@inquirer/testing';
import { createPrompt, matchKeypress, useKeypress, useState } from '../index.ts';

// A prompt that prefills a value into the readline line on Tab, the way a
// prompt can with `rl.write()`: a styled prefill leaves escape sequences in
// `rl.line` that take no column on screen.
const prefillPrompt = createPrompt<string, { prefill: string }>((config, done) => {
  const [value, setValue] = useState('');
  useKeypress((key, rl) => {
    if (matchKeypress(key, 'enter')) {
      done(value);
    } else if (matchKeypress(key, 'tab')) {
      rl.clearLine(0);
      rl.write(config.prefill);
      setValue(config.prefill);
    } else {
      setValue(rl.line);
    }
  });
  return `? Your name ${value}`;
});

// The cursor move that ends a render.
function lastCursorMove(raw: string): string {
  return raw.slice(raw.lastIndexOf('\u001b'));
}

// A style wrapper a prefilled value can carry: the SGR pairs `styleText`
// emits (which emit nothing under vitest, where stdout is not a TTY, hence
// `validateStream`), a 256-color and a truecolor pair, and an OSC-8 link.
const styleArb = fc.constantFrom<(text: string) => string>(
  (text) => styleText('bold', text, { validateStream: false }),
  (text) => styleText('red', text, { validateStream: false }),
  (text) => styleText(['red', 'bold'], text, { validateStream: false }),
  (text) => `\u001b[38;5;154m${text}\u001b[39m`,
  (text) => `\u001b[38;2;255;0;0m${text}\u001b[39m`,
  (text) => `\u001b]8;;https://example.com\u001b\\${text}\u001b]8;;\u001b\\`,
);

// Short text shaped like a name or a value: latin letters, a space and two
// combining marks (so NFC and NFD differ), starting with a letter so it is
// never empty and shrinks to a character or two.
const textArb = fc
  .tuple(
    fc.constantFrom(...'abcdeino'.split('')),
    fc.string({
      unit: fc.constantFrom(...'abcdeino '.split(''), '\u0301', '\u0323'),
      maxLength: 7,
    }),
  )
  .map(([head, tail]) => head + tail);

test.prop([textArb, styleArb])(
  'the cursor ends at the visible width of a styled line',
  async (text, style) => {
    const { answer, events, getScreen } = await render(prefillPrompt, {
      prefill: style(text),
    });

    events.keypress('tab');

    // The prompt is `? Your name ` plus the line, and nothing wraps at the
    // default 80 columns, so the cursor column is the visible width of both:
    // the escape sequences in `rl.line` take no column.
    const visible = stripVTControlCharacters(style(text));
    const expectedColumn = stringWidth(`? Your name ${visible}`);
    expect(lastCursorMove(getScreen({ raw: true }))).toBe(cursorTo(expectedColumn));

    events.keypress('enter');
    await answer;
  },
);
