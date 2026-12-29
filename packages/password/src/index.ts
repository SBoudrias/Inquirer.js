import {
  createPrompt,
  useMemo,
  useState,
  useKeypress,
  usePrefix,
  isEnterKey,
  makeTheme,
} from '@inquirer/core';
import type { Theme, Status } from '@inquirer/core';
import { cursorHide, cursorShow } from '@inquirer/ansi';
import type { PartialDeep } from '@inquirer/type';
import { stripVTControlCharacters } from 'node:util';

type PasswordTheme = {
  style: {
    maskedText: string;
  };
};

const passwordTheme: PasswordTheme = {
  style: {
    maskedText: '[input is masked]',
  },
};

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
        rl.clearLine(0);
        rl.write(value);
        setError(isValid || 'You must provide a valid value');
        setStatus('idle');
      }
    } else if (toggleMask && key.ctrl && key.name === 't') {
      setRevealed((prev) => !prev);
    } else {
      setValue(rl.line);
      setError(undefined);
    }
  });

  const message = theme.style.message(config.message, status);

  const showPlaintext = toggleMask && revealed && status === 'idle';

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
    toggleMask && status === 'idle'
      ? theme.style.keysHelpTip([['ctrl+t', 'toggle visibility']])
      : '',
  ]
    .filter(Boolean)
    .join('\n');

  return [content, bottomContent];
});
