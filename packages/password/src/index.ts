import {
  createPrompt,
  useMemo,
  useState,
  useKeypress,
  usePrefix,
  makeTheme,
  formatKey,
  matchKeypress,
} from '@inquirer/core';
import type { Theme, Status } from '@inquirer/core';
import { cursorHide, cursorShow } from '@inquirer/ansi';
import type { PartialDeep } from '@inquirer/type';
import { stripVTControlCharacters } from 'node:util';

// A shortcut a user writes: the string form, or the object form core matches.
type ShortcutKey = NonNullable<Parameters<typeof matchKeypress>[1]>;

type PasswordTheme = {
  style: {
    maskedText: string;
  };
  /**
   * The chord that reveals the value, and the key its help line shows; `null`
   * turns both off. The deprecated `config.toggleMask: false` clears it.
   */
  shortcuts: {
    toggleMask: ShortcutKey | null;
  };
};

const passwordTheme: PasswordTheme = {
  style: {
    maskedText: '[input is masked]',
  },
  shortcuts: { toggleMask: 'ctrl+t' },
};

// Submit is matched before any shortcut, so a chord on the Enter key it
// matches would never fire: it is dropped with its help line.
function shadowsEnter(spec: ShortcutKey): boolean {
  return matchKeypress({ name: 'enter', ctrl: false, shift: false }, spec);
}

type PasswordConfig = {
  message: string;
  mask?: boolean | string;
  /**
   * @deprecated Use `theme.shortcuts.toggleMask` instead: `null` there turns
   * the chord and its help line off, the same thing `false` means here. Kept
   * for existing callers.
   */
  toggleMask?: boolean;
  validate?: (value: string) => boolean | string | Promise<string | boolean>;
  theme?: PartialDeep<Theme<PasswordTheme>>;
};

export default createPrompt<string, PasswordConfig>((config, done) => {
  const { validate = () => true } = config;
  // `config.toggleMask` is deprecated in `theme.shortcuts.toggleMask`'s favour:
  // `false` clears the theme's chord, so the rest of the prompt reads that one
  // value.
  const theme = useMemo(
    () =>
      // A later theme wins in makeTheme, and an `undefined` one is skipped, so
      // the legacy flag only overrides the chord when it is `false`.
      makeTheme<PasswordTheme>(
        passwordTheme,
        config.theme,
        // oxlint-disable-next-line typescript/no-deprecated -- the prompt honors the legacy toggleMask option
        config.toggleMask === false ? { shortcuts: { toggleMask: null } } : undefined,
      ),
    [
      config.theme,
      // oxlint-disable-next-line typescript/no-deprecated -- the legacy toggleMask option is a memo dependency
      config.toggleMask,
    ],
  );
  // The chord comes from `theme.shortcuts.toggleMask`, where `null` turns it
  // off. Formatting parses the chord, so an unreachable one is a config error,
  // and gives the label the help line prints.
  const toggleChord = useMemo(() => {
    const configured = theme.shortcuts.toggleMask;
    if (configured == null) return null;
    const label = formatKey(configured);
    if (shadowsEnter(configured)) return null;
    return { spec: configured, label };
  }, [theme.shortcuts]);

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

    if (matchKeypress(key, 'enter')) {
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
        rl.clearLine(0);
        rl.write(value);
        setError(isValid || 'You must provide a valid value');
        setStatus('idle');
      }
    } else if (matchKeypress(key, toggleChord?.spec)) {
      // readline edits its line before the prompt sees the key: a chord bound
      // to a printable key, to tab, or to one of readline's line-editing chords
      // (ctrl+u, ctrl+w) would otherwise leak into the value on the next
      // keystroke. Put the line back to what the prompt counts as the value.
      if (rl.line !== value) {
        rl.clearLine(0);
        rl.write(value);
      }
      setRevealed((prev) => !prev);
    } else {
      setValue(rl.line);
      setError(undefined);
    }
  });

  const message = theme.style.message(config.message, status);

  const showPlaintext = toggleChord !== null && revealed && status === 'idle';

  let formattedValue = '';
  if (showPlaintext) {
    formattedValue = value;
  } else if (config.mask) {
    const maskChar = typeof config.mask === 'string' ? config.mask : '*';
    formattedValue = maskChar.repeat(value.length);
  } else if (status !== 'done') {
    formattedValue = theme.style.help(theme.style.maskedText);
  }

  if (status === 'done') {
    formattedValue = theme.style.answer(formattedValue);
  } else if (!config.mask) {
    // Once hidden, the cursor stays hidden until a frame shows it again: show it
    // while the value is revealed so the user can see where they are editing.
    formattedValue += showPlaintext ? cursorShow : cursorHide;
  }

  // An empty answer is the cursor's slot while the prompt takes input. Once
  // settled, pass no part so no slot trails the line.
  const answer =
    status === 'done' && stripVTControlCharacters(formattedValue) === ''
      ? undefined
      : formattedValue;
  const content = theme.style.statusLine({ prefix, message, answer });
  const bottomContent = [
    errorMsg && status !== 'done' ? theme.style.error(errorMsg) : '',
    toggleChord && status === 'idle'
      ? theme.style.keysHelpTip([[toggleChord.label, 'toggle visibility']])
      : '',
  ]
    .filter(Boolean)
    .join('\n');

  return [content, bottomContent];
});
