import {
  createPrompt,
  useMemo,
  useState,
  useKeypress,
  useEffect,
  usePrefix,
  isBackspaceKey,
  isEnterKey,
  isTabKey,
  makeTheme,
} from '@inquirer/core';
import type { Theme, Status } from '@inquirer/core';
import type { PartialDeep } from '@inquirer/type';
import { stripVTControlCharacters } from 'node:util';

type InputTheme = {
  validationFailureMode: 'keep' | 'clear';
  i18n: {
    /** Shown when a `required` prompt is submitted empty. */
    requiredError: string;
    /** Shown when `validate` returns `false` instead of a message. */
    validationError: string;
    /** Shown when the answer does not match `pattern` and no `patternError` is set. */
    patternError: string;
  };
};

const inputTheme: InputTheme = {
  validationFailureMode: 'keep',
  i18n: {
    requiredError: 'A value must be provided',
    validationError: 'A valid value must be provided',
    patternError: 'The value does not match the expected pattern',
  },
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
  /** @deprecated Use `theme.i18n.patternError` instead. */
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
    // oxlint-disable-next-line typescript/no-deprecated -- the prompt honors the legacy patternError option
    const { required, pattern, patternError = theme.i18n.patternError } = config;
    if (required && !value) {
      return theme.i18n.requiredError;
    }

    if (pattern && value.search(pattern) === -1) {
      return patternError;
    }

    if (typeof config.validate === 'function') {
      return (await config.validate(value)) || theme.i18n.validationError;
    }

    return true;
  }

  useKeypress(async (key, rl) => {
    // While validating, keys reach neither the prompt nor readline: Ctrl+D
    // can't end the input, and the answer stays on the line.
    if (status !== 'idle') {
      key.preventDefault();
      return;
    }

    if (isEnterKey(key)) {
      // Readline keeps its line: a rejected answer stays there to be fixed.
      key.preventDefault();
      const answer = value || defaultValue;
      setStatus('loading');

      const isValid = await validate(answer);
      if (isValid === true) {
        setValue(answer);
        setStatus('done');
        done(answer);
      } else {
        if (theme.validationFailureMode === 'clear') {
          rl.clearLine(0);
          setValue('');
        }
        setError(isValid);
        setStatus('idle');
      }
    } else if (isBackspaceKey(key) && !value) {
      if (defaultValue !== '') {
        setDefaultValue('');
        setError(undefined);
      }
    } else if (isTabKey(key)) {
      // Tab completes the default; it never inserts a tab character.
      key.preventDefault();
      if (!value && defaultValue !== '') {
        setDefaultValue('');
        rl.write(defaultValue);
        setValue(defaultValue);
        setError(undefined);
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
