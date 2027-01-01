import { describe, it, expect, vi, afterEach } from 'vitest';
import { styleText } from 'node:util';
import { render } from '@inquirer/testing';
import confirm from './src/index.ts';

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('confirm prompt', () => {
  it('keeps the cursor in the slot after the hint while the answer is empty', async () => {
    // Regression test: the status line drops a part with no visible text — the
    // empty answer — and with it the separator space the cursor sits in. The
    // screen trims trailing whitespace, so pin the raw frame's cursor column:
    // one past the hint, not right after it.
    const { answer, events, getScreen } = await render(confirm, { message: 'Q' });

    expect(getScreen({ raw: true })).toBe('? Q (Y/n)\u001b[11G');

    // The first keystroke fills the slot instead of moving the gap.
    events.type('y');
    expect(getScreen({ raw: true }).endsWith('\u001b[12G')).toBe(true);
    expect(getScreen()).toBe('? Q (Y/n) y');

    events.keypress('enter');
    await expect(answer).resolves.toEqual(true);
  });

  it('handles "yes"', async () => {
    const { answer, events, getScreen } = await render(confirm, {
      message: 'Do you want to proceed?',
    });

    expect(getScreen()).toMatchInlineSnapshot('"? Do you want to proceed? (Y/n)"');

    events.type('Yes');
    expect(getScreen()).toMatchInlineSnapshot('"? Do you want to proceed? (Y/n) Yes"');

    events.keypress('enter');

    await expect(answer).resolves.toEqual(true);
    expect(getScreen()).toMatchInlineSnapshot(`"✔ Do you want to proceed? Yes"`);
  });

  it('handles "no"', async () => {
    const { answer, events, getScreen } = await render(confirm, {
      message: 'Do you want to proceed?',
    });

    expect(getScreen()).toMatchInlineSnapshot('"? Do you want to proceed? (Y/n)"');

    events.type('No');
    expect(getScreen()).toMatchInlineSnapshot('"? Do you want to proceed? (Y/n) No"');

    events.keypress('enter');

    await expect(answer).resolves.toEqual(false);
    expect(getScreen()).toMatchInlineSnapshot(`"✔ Do you want to proceed? No"`);
  });

  it('handles "y"', async () => {
    const { answer, events, getScreen } = await render(confirm, {
      message: 'Do you want to proceed?',
    });

    expect(getScreen()).toMatchInlineSnapshot('"? Do you want to proceed? (Y/n)"');

    events.type('y');
    expect(getScreen()).toMatchInlineSnapshot('"? Do you want to proceed? (Y/n) y"');

    events.keypress('enter');

    await expect(answer).resolves.toEqual(true);
    expect(getScreen()).toMatchInlineSnapshot(`"✔ Do you want to proceed? Yes"`);
  });

  it('handles "n"', async () => {
    const { answer, events, getScreen } = await render(confirm, {
      message: 'Do you want to proceed?',
    });

    expect(getScreen()).toMatchInlineSnapshot('"? Do you want to proceed? (Y/n)"');

    events.type('n');
    expect(getScreen()).toMatchInlineSnapshot('"? Do you want to proceed? (Y/n) n"');

    events.keypress('enter');

    await expect(answer).resolves.toEqual(false);
    expect(getScreen()).toMatchInlineSnapshot(`"✔ Do you want to proceed? No"`);
  });

  it('ignores surrounding whitespace', async () => {
    const { answer, events, getScreen } = await render(confirm, {
      message: 'Do you want to proceed?',
    });

    events.type('  yes  ');
    events.keypress('enter');

    await expect(answer).resolves.toEqual(true);
    expect(getScreen()).toMatchInlineSnapshot(`"✔ Do you want to proceed? Yes"`);
  });

  it('uses default (yes) on empty input', async () => {
    const { answer, events, getScreen } = await render(confirm, {
      message: 'Do you want to proceed?',
      default: true,
    });

    expect(getScreen()).toMatchInlineSnapshot('"? Do you want to proceed? (Y/n)"');

    events.keypress('enter');

    await expect(answer).resolves.toEqual(true);
    expect(getScreen()).toMatchInlineSnapshot(`"✔ Do you want to proceed? Yes"`);
  });

  it('uses default (no) on empty input', async () => {
    const { answer, events, getScreen } = await render(confirm, {
      message: 'Do you want to proceed?',
      default: false,
    });

    expect(getScreen()).toMatchInlineSnapshot('"? Do you want to proceed? (y/N)"');

    events.keypress('enter');

    await expect(answer).resolves.toEqual(false);
    expect(getScreen()).toMatchInlineSnapshot(`"✔ Do you want to proceed? No"`);
  });

  it('accepts explicit undefined as default', async () => {
    const defaultValue: boolean | undefined = undefined;
    const { answer, events } = await render(confirm, {
      message: 'Do you want to proceed?',
      default: defaultValue,
    });

    events.type('y');
    events.keypress('enter');
    await expect(answer).resolves.toEqual(true);
  });

  it('shows an error and keeps prompting on unrecognized input', async () => {
    const { answer, events, getScreen } = await render(confirm, {
      message: 'Do you want to proceed?',
      default: true,
    });

    expect(getScreen()).toMatchInlineSnapshot('"? Do you want to proceed? (Y/n)"');

    events.type('foobar');
    events.keypress('enter');

    // The unrecognized input is rejected: the prompt stays active and an
    // error is shown instead of silently falling back on the default.
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Do you want to proceed? (Y/n) foobar
      > The answer must be "Yes" or "No""
    `);

    // The user can edit the rejected input and answer again: it is still on
    // the line, so Backspace removes its last character.
    events.keypress('backspace');
    expect(getScreen().split('\n')[0]?.trimEnd()).toBe(
      '? Do you want to proceed? (Y/n) fooba',
    );
    for (const _ of 'fooba') events.keypress('backspace');
    events.type('n');
    events.keypress('enter');

    await expect(answer).resolves.toEqual(false);
    expect(getScreen()).toMatchInlineSnapshot(`"✔ Do you want to proceed? No"`);
  });

  it('allows customizing the error message from the theme', async () => {
    const { answer, events, getScreen } = await render(confirm, {
      message: 'Do you want to proceed?',
      theme: {
        keywords: { error: () => 'Nope!' },
      },
    });

    events.type('foobar');
    events.keypress('enter');

    expect(getScreen()).toMatchInlineSnapshot(`
      "? Do you want to proceed? (Y/n) foobar
      > Nope!"
    `);

    for (const _ of 'foobar') events.keypress('backspace');
    events.type('y');
    events.keypress('enter');

    await expect(answer).resolves.toEqual(true);
  });

  it('supports transformer option', async () => {
    const { answer, events, getScreen } = await render(confirm, {
      message: 'Do you want to proceed?',
      transformer: (value: boolean) => (value ? 'Oui!' : 'Oh non!'),
    });

    expect(getScreen()).toMatchInlineSnapshot('"? Do you want to proceed? (Y/n)"');

    events.keypress('enter');

    await expect(answer).resolves.toEqual(true);
    expect(getScreen()).toMatchInlineSnapshot('"✔ Do you want to proceed? Oui!"');
  });

  it('accepts localized keywords from the theme', async () => {
    const { answer, events, getScreen } = await render(confirm, {
      message: 'Voulez-vous continuer?',
      default: false,
      theme: {
        keywords: { yes: 'Oui', no: 'Non' },
      },
    });

    expect(getScreen()).toMatchInlineSnapshot('"? Voulez-vous continuer? (o/N)"');

    events.type('oui');
    events.keypress('enter');

    await expect(answer).resolves.toEqual(true);
    // The localized keyword is displayed once done.
    expect(getScreen()).toMatchInlineSnapshot('"✔ Voulez-vous continuer? Oui"');
  });

  it('matches and hints styled keywords from the theme', async () => {
    vi.stubEnv('FORCE_COLOR', '1');
    const yes = styleText('green', 'Oui');
    const no = styleText('red', 'Non');
    const { answer, events, getScreen, getFullOutput } = await render(confirm, {
      message: 'Voulez-vous continuer?',
      theme: { keywords: { yes, no } },
    });

    // The hint shows the first letter the user sees, not the style's bytes.
    expect(getScreen()).toMatchInlineSnapshot('"? Voulez-vous continuer? (O/n)"');

    events.type('oui');
    events.keypress('enter');

    await expect(answer).resolves.toEqual(true);
    expect(getScreen()).toMatchInlineSnapshot('"✔ Voulez-vous continuer? Oui"');
    // The keyword is displayed with the style the theme gave it.
    expect(await getFullOutput({ raw: true })).toContain(yes);
  });

  it('errors on an unknown answer with the styled keywords as given', async () => {
    vi.stubEnv('FORCE_COLOR', '1');
    const yes = styleText('green', 'Oui');
    const no = styleText('red', 'Non');
    const { answer, events, getScreen } = await render(confirm, {
      message: 'Voulez-vous continuer?',
      theme: { keywords: { yes, no } },
    });

    events.type('peut-être');
    events.keypress('enter');

    expect(getScreen()).toContain('The answer must be "Oui" or "Non"');

    for (const _ of 'peut-être') events.keypress('backspace');
    events.type('non');
    events.keypress('enter');

    await expect(answer).resolves.toEqual(false);
  });

  it.each([
    ['Sí', 'No', 'Si\u0301', true],
    ['Sim', 'Não', 'NA\u0303O', false],
    ['E\u0301videmment', 'Non', 'É', true],
    // The full no-keyword takes priority over a prefix of the yes-keyword.
    ['Éclair', 'E\u0301', 'É', false],
  ] as const)(
    'accepts canonically equivalent input for %s/%s',
    async (yes, no, input, expected) => {
      const { answer, events, getScreen } = await render(confirm, {
        message: 'Continue?',
        default: !expected,
        theme: { keywords: { yes, no } },
      });

      events.type(input);
      events.keypress('enter');

      expect(getScreen()).toContain('✔ Continue?');
      await expect(answer).resolves.toBe(expected);
    },
  );

  it('accepts y/n even when the keywords are localized', async () => {
    const { answer, events } = await render(confirm, {
      message: '确认?',
      default: false,
      theme: {
        keywords: { yes: '是', no: '否' },
      },
    });

    // Typing y/n is the terminal muscle memory, whatever the locale is.
    events.type('y');
    events.keypress('enter');

    await expect(answer).resolves.toEqual(true);
  });

  it('answers no when the no-keyword is a prefix of the yes-keyword', async () => {
    // Typing the full no-keyword used to answer yes: "No" is a prefix of
    // "Nope-not", and prefix matching checked the yes-keyword first.
    const { answer, events } = await render(confirm, {
      message: 'Proceed?',
      theme: {
        keywords: { yes: 'Nope-not', no: 'No' },
      },
    });

    events.type('No');
    events.keypress('enter');

    await expect(answer).resolves.toEqual(false);
  });

  it('keeps the built-in n answering no when the yes-keyword starts with n', async () => {
    // A single "n" used to answer yes: the custom yes-keyword "Nai" starts
    // with "n" and prefix matching ran before the built-in short answers.
    const { answer, events } = await render(confirm, {
      message: 'Proceed?',
      theme: {
        keywords: { yes: 'Nai', no: 'Ochi' },
      },
    });

    events.type('n');
    events.keypress('enter');

    await expect(answer).resolves.toEqual(false);

    // Typing the custom keyword in full still answers yes.
    const { answer: yesAnswer, events: yesEvents } = await render(confirm, {
      message: 'Proceed?',
      theme: {
        keywords: { yes: 'Nai', no: 'Ochi' },
      },
    });

    yesEvents.type('nai');
    yesEvents.keypress('enter');

    await expect(yesAnswer).resolves.toEqual(true);
  });

  it('highlights the default keyword in scripts without case (e.g. Chinese)', async () => {
    vi.stubEnv('FORCE_COLOR', '1');
    const { answer, events, getScreen } = await render(confirm, {
      message: '确认?',
      default: false,
      theme: {
        keywords: { yes: '是', no: '否' },
      },
    });

    // The default (否) is highlighted with a color, while the non-default (是)
    // stays plain.
    const raw = getScreen({ raw: true });
    expect(raw).toContain(styleText('cyan', '否'));
    expect(raw).not.toContain(styleText('cyan', '是'));

    events.type('是');
    events.keypress('enter');

    await expect(answer).resolves.toEqual(true);
    expect(getScreen()).toMatchInlineSnapshot('"✔ 确认? 是"');
  });

  it.each([
    ['Sí', 'Não', true, '(S/n)'],
    ['\u00c9videmment', 'Non', true, '(\u00c9/n)'],
    ['Y', 'N', false, '(y/N)'],
    ['', 'No', false, '(/N)'],
    ['👍', '👎', true, '(👍/👎)'],
    ['𐐨', '𐐩', false, '(𐐨/𐐁)'],
    // The screen renderer NFC-normalizes its output, so the decomposed
    // E + combining acute in the keyword surfaces as the precomposed É.
    ['E\u0301videmment', 'Non', true, '(\u00c9/n)'],
  ] as const)('shows complete initials for %s and %s', async (yes, no, value, hint) => {
    const { answer, events, getScreen } = await render(confirm, {
      message: 'Continue?',
      default: value,
      theme: { keywords: { yes, no } },
    });

    expect(getScreen()).toContain(hint);
    events.keypress('enter');
    await expect(answer).resolves.toBe(value);
  });

  it('toggle between values with the tab key', async () => {
    const { answer, events, getScreen } = await render(confirm, {
      message: 'Do you want to proceed?',
    });

    expect(getScreen()).toMatchInlineSnapshot('"? Do you want to proceed? (Y/n)"');

    events.keypress('tab');
    expect(getScreen()).toMatchInlineSnapshot(`"? Do you want to proceed? (Y/n) No"`);

    events.keypress('tab');
    expect(getScreen()).toMatchInlineSnapshot(`"? Do you want to proceed? (Y/n) Yes"`);

    events.keypress('tab');
    expect(getScreen()).toMatchInlineSnapshot(`"? Do you want to proceed? (Y/n) No"`);

    events.keypress('enter');
    await expect(answer).resolves.toEqual(false);
    expect(getScreen()).toMatchInlineSnapshot('"✔ Do you want to proceed? No"');
  });

  it('clears the error when tab fills in the answer', async () => {
    const { answer, events, getScreen } = await render(confirm, {
      message: 'Do you want to proceed?',
    });

    events.type('x');
    events.keypress('enter');
    expect(getScreen()).toContain('The answer must be "Yes" or "No"');

    events.keypress('tab');
    expect(getScreen()).toMatchInlineSnapshot('"? Do you want to proceed? (Y/n) No"');

    events.keypress('enter');
    await expect(answer).resolves.toEqual(false);
  });

  // The displayed answer and readline's line must stay in sync: after any
  // handler rewrites the shown value, the next keystroke edits what is shown
  // — typing appends, Backspace removes one character. The unrecognized-
  // input rejection is covered above ("shows an error and keeps prompting").
  it('keeps the tab-toggled answer editable', async () => {
    const { answer, events, getScreen } = await render(confirm, {
      message: 'Do you want to proceed?',
    });

    // Tab replaces what was typed rather than appending to it.
    events.type('y');
    events.keypress('tab');
    expect(getScreen()).toContain('? Do you want to proceed? (Y/n) No');

    // Typing appends to the shown answer...
    events.type('p');
    expect(getScreen().split('\n')[0]?.trimEnd()).toBe(
      '? Do you want to proceed? (Y/n) Nop',
    );

    // ...and Backspace removes exactly one character.
    events.keypress('backspace');
    expect(getScreen().split('\n')[0]?.trimEnd()).toBe(
      '? Do you want to proceed? (Y/n) No',
    );

    events.keypress('enter');
    await expect(answer).resolves.toEqual(false);
    expect(getScreen()).toMatchInlineSnapshot('"✔ Do you want to proceed? No"');
  });

  it('keeps a styled tab-toggled keyword editable', async () => {
    vi.stubEnv('FORCE_COLOR', '1');
    const yes = styleText('green', 'Oui');
    const no = styleText('red', 'Non');
    const { answer, events, getScreen, getFullOutput } = await render(confirm, {
      message: 'Continuer?',
      theme: { keywords: { yes, no } },
    });

    events.keypress('tab');
    expect(getScreen()).toContain('? Continuer? (O/n) Non');

    // One Backspace removes the last visible letter, not a byte of the style
    // that was holding it, so typing over the keyword reaches "oui".
    for (const _ of 'Non') events.keypress('backspace');
    events.type('oui');
    events.keypress('enter');

    await expect(answer).resolves.toEqual(true);
    expect(await getFullOutput({ raw: true })).toContain(yes);
  });
});
