import {
  createPrompt,
  useMemo,
  useState,
  useKeypress,
  useEffect,
  usePrefix,
  matchKeypress,
  makeTheme,
} from '@inquirer/core';
import type { Theme, Status, KeySpec } from '@inquirer/core';
import type { PartialDeep } from '@inquirer/type';
import { stripVTControlCharacters } from 'node:util';

// The prompt's own keys, declared once: the match reads these specs.
const ownKeys = {
  enter: { name: 'enter', ctrl: 'any' },
  backspace: { name: 'backspace', ctrl: 'any' },
  tab: { name: 'tab', ctrl: 'any' },
} as const satisfies Record<string, KeySpec>;

type InputTheme = {
  validationFailureMode: 'keep' | 'clear';
};

const inputTheme: InputTheme = {
  validationFailureMode: 'keep',
};

type InputConfig = {
  message: string;
  default?: string | undefined;
  prefill?: 'tab' | 'editable';
  required?: boolean;
  transformer?: (value: string, { isFinal }: { isFinal: boolean }) => string;
  validate?: (value: string) => boolean | string | Promise<string | boolean>;
  theme?: PartialDeep<Theme<InputTheme>>;
  pattern?: RegExp;
  patternError?: string;
};

export default createPrompt<string, InputConfig>((config, done) => {
  const { prefill = 'tab' } = config;
  const theme = useMemo(
    () => makeTheme<InputTheme>(inputTheme, config.theme),
    [config.theme],
  );
  const [status, setStatus] = useState<Status>('idle');
  // Coerce to string to handle runtime values that may be numbers despite TypeScript types
  // oxlint-disable-next-line typescript/no-unnecessary-type-conversion
  const [defaultValue, setDefaultValue] = useState<string>(String(config.default ?? ''));
  const [errorMsg, setError] = useState<string>();
  const [value, setValue] = useState<string>('');

  const prefix = usePrefix({ status, theme });

  async function validate(value: string): Promise<true | string> {
    const { required, pattern, patternError = 'Invalid input' } = config;
    if (required && !value) {
      return 'You must provide a value';
    }

    if (pattern && value.search(pattern) === -1) {
      return patternError;
    }

    if (typeof config.validate === 'function') {
      return (await config.validate(value)) || 'You must provide a valid value';
    }

    return true;
  }

  useKeypress(async (key, rl) => {
    // Ignore keypress while our prompt is doing other processing.
    if (status !== 'idle') {
      return;
    }

    if (matchKeypress(key, ownKeys.enter)) {
      const answer = value || defaultValue;
      setStatus('loading');

      const isValid = await validate(answer);
      if (isValid === true) {
        setValue(answer);
        setStatus('done');
        done(answer);
      } else {
        // Keys pressed while validating were ignored, but readline still added them to its line.
        rl.clearLine(0);
        if (theme.validationFailureMode === 'clear') {
          setValue('');
        } else {
          // Reset the readline line value to the previous value. On line event, the value
          // get cleared, forcing the user to re-enter the value instead of fixing it.
          rl.write(value);
        }
        setError(isValid);
        setStatus('idle');
      }
    } else if (matchKeypress(key, ownKeys.backspace) && !value) {
      if (defaultValue !== '') {
        setDefaultValue('');
        setError(undefined);
      }
    } else if (matchKeypress(key, ownKeys.tab)) {
      if (!value && defaultValue !== '') {
        setDefaultValue('');
        rl.clearLine(0); // Remove the tab character.
        rl.write(defaultValue);
        setValue(defaultValue);
        setError(undefined);
      } else if (rl.line !== value) {
        // Undo just the tab readline inserted, keeping the cursor in place.
        rl.write('', { name: 'backspace' });
      }
    } else {
      setValue(rl.line);
      setError(undefined);
    }
  });

  // If prefill is set to 'editable' cut out the default value and paste into current state and the user's cli buffer
  // They can edit the value immediately instead of needing to press 'tab'
  useEffect((rl) => {
    if (prefill === 'editable' && defaultValue) {
      setDefaultValue('');
      rl.write(defaultValue);
      setValue(defaultValue);
    }
  }, []);

  const message = theme.style.message(config.message, status);
  let formattedValue = value;
  if (typeof config.transformer === 'function') {
    formattedValue = config.transformer(value, { isFinal: status === 'done' });
  } else if (status === 'done') {
    formattedValue = theme.style.answer(value);
  }

  let defaultStr;
  if (defaultValue && status !== 'done' && !value) {
    defaultStr = theme.style.defaultAnswer(defaultValue);
  }

  const error = errorMsg && status !== 'done' ? theme.style.error(errorMsg) : '';

  return [
    theme.style.statusLine({
      prefix,
      message,
      defaultValue: defaultStr,
      // An empty answer is the cursor's slot while the prompt takes input;
      // once settled, pass no part so no slot trails the line.
      answer:
        status === 'done' && stripVTControlCharacters(formattedValue) === ''
          ? undefined
          : formattedValue,
    }),
    error,
  ];
});
