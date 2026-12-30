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
import type { Theme, Status, KeySpec, KeypressEvent } from '@inquirer/core';
import { cursorHide, cursorShow } from '@inquirer/ansi';
import type { PartialDeep } from '@inquirer/type';
import { stripVTControlCharacters } from 'node:util';

// A shortcut a user writes: the string form, or the object form core matches.
type ShortcutKey = KeySpec | string;

type PasswordTheme = {
  style: {
    maskedText: string;
  };
  /**
   * The chord that reveals the value, and the key its help line shows; `null`
   * turns both off. `config.toggleMask: false` turns them off too.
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

// The prompt's own key, declared once: submit is matched before any shortcut,
// so a chord on Enter would never fire and is dropped with its help line.
const enterKey = { name: 'enter', ctrl: 'any' } as const satisfies KeySpec;
const enterPresses: KeypressEvent[] = [
  { name: enterKey.name, ctrl: false, shift: false },
  { name: enterKey.name, ctrl: true, shift: false },
  { name: enterKey.name, ctrl: false, shift: true },
  { name: enterKey.name, ctrl: true, shift: true },
];

function shadowsEnter(spec: ShortcutKey): boolean {
  return enterPresses.some((press) => matchKeypress(press, spec));
}

type PasswordConfig = {
  message: string;
  mask?: boolean | string;
  toggleMask?: boolean;
  validate?: (value: string) => boolean | string | Promise<string | boolean>;
  theme?: PartialDeep<Theme<PasswordTheme>>;
};

export default createPrompt<string, PasswordConfig>((config, done) => {
  const { toggleMask = true, validate = () => true } = config;
  const theme = useMemo(
    () => makeTheme<PasswordTheme>(passwordTheme, config.theme),
    [config.theme],
  );
  // `config.toggleMask: false` keeps its meaning — no chord and no help line.
  // Otherwise the chord comes from `theme.shortcuts.toggleMask`, where `null`
  // turns it off. Formatting parses the chord, so an unreachable one is a
  // config error, and gives the label the help line prints.
  const toggleChord = useMemo(() => {
    const configured = toggleMask ? theme.shortcuts.toggleMask : null;
    if (configured == null) return null;
    const label = formatKey(configured);
    if (shadowsEnter(configured)) return null;
    return { spec: configured, label };
  }, [toggleMask, theme.shortcuts]);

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

    if (matchKeypress(key, enterKey)) {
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
