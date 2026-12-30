import {
  createPrompt,
  useMemo,
  useState,
  useKeypress,
  matchKeypress,
  usePrefix,
  makeTheme,
} from '@inquirer/core';
import type { Theme, Status, KeySpec } from '@inquirer/core';
import type { PartialDeep } from '@inquirer/type';
import { stripVTControlCharacters, styleText } from 'node:util';

// The prompt's own keys, declared once: the match reads these specs.
const ownKeys = {
  enter: { name: 'enter', ctrl: 'any' },
  tab: { name: 'tab', ctrl: 'any' },
} as const satisfies Record<string, KeySpec>;

type ConfirmConfig = {
  message: string;
  default?: boolean | undefined;
  transformer?: (value: boolean) => string;
  theme?: PartialDeep<Theme<ConfirmTheme>>;
};

type ConfirmTheme = {
  /**
   * Words accepted as "yes" and "no" answers. Matching is prefix-based and
   * case-insensitive, and the first character of each word is shown in the
   * hint. These words are also displayed once the prompt is answered.
   * Regardless of these keywords, the built-in `y`/`n`/`yes`/`no` answers are
   * always accepted.
   *
   * A keyword may be styled (e.g. `styleText('green', 'Oui')`): matching and
   * the hint's initial read the visible text, while the answer and the error
   * message display the keyword as given.
   */
  keywords: {
    yes: string;
    no: string;
    /**
     * Message shown when the submitted input matches no keyword. Receives the
     * yes/no keywords; this is how `@inquirer/i18n` localizes the message.
     */
    error: (keywords: { yes: string; no: string }) => string;
  };
  style: {
    /**
     * Style the character representing the default answer in the hint (e.g.
     * "Y/n"). Uppercases it by default; scripts without case (e.g. Chinese)
     * are highlighted with a color instead.
     */
    confirmDefault: (text: string) => string;
  };
};

// Lazily initialized on first non-ASCII/combining keyword so importing confirm
// (or @inquirer/prompts / inquirer / @inquirer/i18n) does not pay ICU startup.
let segmenter: Intl.Segmenter | undefined;

function isSingleCharAsciiOrLatin1(code: number): boolean {
  return (code >= 0x20 && code <= 0x7e) || (code >= 0xa0 && code <= 0xff);
}

function keywordInitial(keyword: string): string {
  // Keywords can be styled (`yes: GREEN('Oui')`); the hint shows the first
  // character the user sees, not the first byte of the style.
  const plain = stripVTControlCharacters(keyword);
  const firstChar = plain[0];
  if (firstChar === undefined) return '';

  // Printable ASCII/Latin-1 followed by printable ASCII/Latin-1 (or end of
  // string) is always a single grapheme cluster under UAX #29, avoiding ICU
  // Segmenter initialization for the common Latin-script keywords (Yes/No,
  // Oui/Non, Sí/No, Sim/Não).
  if (
    isSingleCharAsciiOrLatin1(firstChar.charCodeAt(0)) &&
    (plain.length === 1 || isSingleCharAsciiOrLatin1(plain.charCodeAt(1)))
  ) {
    return firstChar.toLowerCase();
  }

  segmenter ??= new Intl.Segmenter();
  return segmenter.segment(plain).containing(0)?.segment.toLowerCase() ?? '';
}

// Compare what the user reads: keywords can be styled, and escape sequences are
// neither typed nor displayed. NFC-normalize to match the screen renderer even
// when an accent was typed separately.
function normalizeKeyword(value: string): string {
  return stripVTControlCharacters(value).toLowerCase().normalize();
}

const confirmTheme: ConfirmTheme = {
  keywords: {
    yes: 'Yes',
    no: 'No',
    error: ({ yes, no }) => `You must answer with "${yes}" or "${no}"`,
  },
  style: {
    confirmDefault: (text: string) => {
      if (text.toLowerCase() === text.toUpperCase()) {
        return styleText('cyan', text);
      }
      return text.toUpperCase();
    },
  },
};

export default createPrompt<boolean, ConfirmConfig>((config, done) => {
  const [status, setStatus] = useState<Status>('idle');
  const [value, setValue] = useState('');
  const [errorMsg, setError] = useState<string>();
  const theme = useMemo(
    () => makeTheme<ConfirmTheme>(confirmTheme, config.theme),
    [config.theme],
  );
  const prefix = usePrefix({ status, theme });

  const { yes, no } = theme.keywords;
  // The hint shows the first character of each label, lowercased; the default
  // side is then uppercased (or colored) by `confirmDefault`.
  const yesHint = keywordInitial(yes);
  const noHint = keywordInitial(no);
  const hint =
    config.default === false
      ? `${yesHint}/${theme.style.confirmDefault(noHint)}`
      : `${theme.style.confirmDefault(yesHint)}/${noHint}`;

  function boolToString(value: boolean): string {
    return value ? yes : no;
  }
  const { transformer = boolToString } = config;

  // Note: the built-in English `y`/`n`/`yes`/`no` answers are always accepted,
  // whatever the localized keywords are; typing a single ASCII key is the
  // terminal muscle memory, even in non-Latin locales.
  function getBooleanValue(value: string): boolean | undefined {
    const v = normalizeKeyword(value.trim());
    // Empty input selects the default answer (the one highlighted in the hint).
    if (v === '') return config.default !== false;
    const yesKeyword = normalizeKeyword(yes);
    const noKeyword = normalizeKeyword(no);
    // Exact matches first, so typing the full no-keyword never answers yes
    // just because the yes-keyword happens to start the same way (e.g.
    // yes: "Nope-not", no: "No").
    if (v === yesKeyword) return true;
    if (v === noKeyword) return false;
    // The built-in English short answers come before prefix matching: a
    // single `n` must answer no even when the yes-keyword starts with `n`
    // (e.g. yes: "Nai").
    if (v === 'y' || v === 'yes') return true;
    if (v === 'n' || v === 'no') return false;
    // Prefix matching, keywords before built-ins.
    if (yesKeyword.startsWith(v)) return true;
    if (noKeyword.startsWith(v)) return false;
    if ('yes'.startsWith(v)) return true;
    if ('no'.startsWith(v)) return false;
    // Unrecognized input is rejected by the caller (shows an error).
    return undefined;
  }

  useKeypress((key, rl) => {
    if (status !== 'idle') return;

    if (matchKeypress(key, ownKeys.enter)) {
      const answer = getBooleanValue(value);
      if (answer === undefined) {
        // Reject unrecognized input instead of silently falling back on the
        // default. Restore the typed input (the line event cleared it).
        rl.write(value);
        setError(theme.keywords.error({ yes, no }));
        return;
      }

      setValue(transformer(answer));
      setStatus('done');
      done(answer);
    } else if (matchKeypress(key, ownKeys.tab)) {
      // The keyword can be styled for the answer display; the editable line
      // takes the text the user sees, so a Backspace or a keystroke edits
      // characters instead of the escape sequences.
      const answer = stripVTControlCharacters(
        boolToString(!(getBooleanValue(value) ?? config.default !== false)),
      );
      rl.clearLine(0); // Remove the tab character.
      rl.write(answer);
      setValue(answer);
      setError(undefined);
    } else {
      setValue(rl.line);
      setError(undefined);
    }
  });

  let formattedValue = value;
  let defaultValue = '';
  if (status === 'done') {
    formattedValue = theme.style.answer(value);
  } else {
    defaultValue = theme.style.defaultAnswer(hint);
  }

  const message = theme.style.message(config.message, status);
  const error = errorMsg && status !== 'done' ? theme.style.error(errorMsg) : '';

  return [
    theme.style.statusLine({
      prefix,
      message,
      defaultValue: status === 'done' ? undefined : defaultValue,
      // An empty answer is the cursor's slot while the prompt takes input.
      // Once settled, pass no part so no slot trails the line.
      answer:
        status === 'done' && stripVTControlCharacters(formattedValue) === ''
          ? undefined
          : formattedValue,
    }),
    error,
  ];
});
