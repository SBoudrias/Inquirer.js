import {
  createPrompt,
  useMemo,
  useState,
  useKeypress,
  usePrefix,
  makeTheme,
  formatKey,
  matchKeypress,
  isEnterKey,
} from '@inquirer/core';
import type { Theme, Status } from '@inquirer/core';
import { cursorHide, cursorShow } from '@inquirer/ansi';
import type { InquirerReadline, PartialDeep } from '@inquirer/type';
import { stripVTControlCharacters } from 'node:util';

type ShortcutKey = { name: string; ctrl?: boolean; shift?: boolean };

type PasswordTheme = {
  style: {
    maskedText: string;
  };
  /** The key that reveals the value; `null` turns it and its help line off. */
  shortcuts: {
    toggleMask: ShortcutKey | string | null;
  };
};

const passwordTheme: PasswordTheme = {
  style: {
    maskedText: '[input is masked]',
  },
  shortcuts: { toggleMask: { name: 't', ctrl: true } },
};

type PasswordConfig = {
  message: string;
  mask?: boolean | string;
  /** @deprecated Use `theme.shortcuts.toggleMask` instead; `null` there is `false` here. */
  toggleMask?: boolean;
  validate?: (value: string) => boolean | string | Promise<string | boolean>;
  theme?: PartialDeep<Theme<PasswordTheme>>;
};

/** The value as the status line shows it: plain, masked, or the masked-text hint. */
function formatValue({
  value,
  revealed,
  status,
  mask,
  theme,
}: {
  value: string;
  revealed: boolean;
  status: Status;
  mask: PasswordConfig['mask'];
  theme: Theme<PasswordTheme>;
}): string {
  const showPlaintext = revealed && status === 'idle';

  let formattedValue = '';
  if (showPlaintext) {
    formattedValue = value;
  } else if (mask) {
    const maskChar = typeof mask === 'string' ? mask : '*';
    formattedValue = maskChar.repeat(value.length);
  } else if (status !== 'done') {
    formattedValue = theme.style.help(theme.style.maskedText);
  }

  if (status === 'done') {
    return theme.style.answer(formattedValue);
  }
  if (!mask) {
    // Once hidden, the cursor stays hidden until a frame shows it again: show it
    // while the value is revealed so the user can see where they are editing.
    formattedValue += showPlaintext ? cursorShow : cursorHide;
  }
  return formattedValue;
}

// Whether `line` is `value` with one character inserted anywhere: the key just
// typed, wherever the cursor was. Past the first difference, skipping that one
// character must give the rest of the value.
function isOneInsertion(line: string, value: string): boolean {
  if (line.length !== value.length + 1) return false;
  let i = 0;
  while (i < value.length && line[i] === value[i]) i++;
  return line.slice(i + 1) === value.slice(i);
}

// Readline has already applied the key to its line (a letter, a tab, ctrl+u's
// wipe, keys typed while validating): put the prompt's own value back. One
// typed character is removed with a backspace, which keeps the cursor in place;
// the guarded rewrite is what makes sure the line ends up as the value.
function restoreLine(rl: InquirerReadline, value: string): void {
  if (isOneInsertion(rl.line, value)) {
    rl.write('', { name: 'backspace' });
  }
  if (rl.line !== value) {
    rl.clearLine(0);
    rl.write(value);
  }
}

export default createPrompt<string, PasswordConfig>((config, done) => {
  const { validate = () => true } = config;
  const theme = useMemo(
    () =>
      makeTheme<PasswordTheme>(
        passwordTheme,
        config.theme,
        // The legacy `toggleMask: false` turns the key off, over the theme.
        // oxlint-disable-next-line typescript/no-deprecated -- the prompt honors the legacy toggleMask option
        config.toggleMask === false ? { shortcuts: { toggleMask: null } } : undefined,
      ),
    [
      config.theme,
      // oxlint-disable-next-line typescript/no-deprecated -- the legacy toggleMask option is a memo dependency
      config.toggleMask,
    ],
  );
  const [status, setStatus] = useState<Status>('idle');
  const [errorMsg, setError] = useState<string>();
  const [value, setValue] = useState<string>('');
  const [revealed, setRevealed] = useState(false);

  const prefix = usePrefix({ status, theme });

  useKeypress(async (key, rl) => {
    // Ignore keypress while our prompt is doing other processing.
    if (status !== 'idle') {
      return;
    }

    if (isEnterKey(key)) {
      const answer = value;
      setStatus('loading');
      const isValid = await validate(answer);
      if (isValid === true) {
        setValue(answer);
        setStatus('done');
        done(answer);
      } else {
        // Keys pressed while validating were ignored, but readline still added them to its line.
        // Reset the readline line value to the previous value. On line event, the value
        // get cleared, forcing the user to re-enter the value instead of fixing it.
        restoreLine(rl, value);
        setError(isValid || 'You must provide a valid value');
        setStatus('idle');
      }
    } else if (matchKeypress(key, theme.shortcuts.toggleMask)) {
      // The key must not reach the value.
      restoreLine(rl, value);
      setRevealed((prev) => !prev);
    } else {
      setValue(rl.line);
      setError(undefined);
    }
  });

  const message = theme.style.message(config.message, status);

  const formattedValue = formatValue({
    value,
    revealed,
    status,
    mask: config.mask,
    theme,
  });

  // An empty answer is the cursor's slot while the prompt takes input. Once
  // settled, pass no part so no slot trails the line.
  const answer =
    status === 'done' && stripVTControlCharacters(formattedValue) === ''
      ? undefined
      : formattedValue;
  const content = theme.style.statusLine({ prefix, message, answer });
  const bottomContent = [
    errorMsg && status !== 'done' ? theme.style.error(errorMsg) : '',
    status === 'idle' && theme.shortcuts.toggleMask !== null
      ? theme.style.keysHelpTip([
          [formatKey(theme.shortcuts.toggleMask), 'toggle visibility'],
        ])
      : '',
  ]
    .filter(Boolean)
    .join('\n');

  return [content, bottomContent];
});
