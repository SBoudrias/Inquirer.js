import {
  createPrompt,
  useMemo,
  useState,
  useKeypress,
  usePrefix,
  isBackspaceKey,
  isEnterKey,
  isTabKey,
  makeTheme,
} from '@inquirer/core';
import type { Theme, Status } from '@inquirer/core';
import type { PartialDeep } from '@inquirer/type';
import { stripVTControlCharacters } from 'node:util';
import { isStepOf } from './is-step-of.ts';

// Only plain decimal forms are accepted. `Number()` alone would also parse
// JS-only numeric literals (`0x10`, `0b11`, `0o7`, `1_000`) and `Infinity`,
// which are almost never what a person meant to type. Scientific notation
// (`1e3`) stays accepted: it is a legitimate way to write large numbers, and
// number defaults stringify to it once they grow past 1e21.
const PLAIN_DECIMAL = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;

type NumberConfig<Required extends boolean = boolean> = {
  message: string;
  default?: number | undefined;
  min?: number;
  max?: number;
  step?: number | 'any';
  required?: Required;
  validate?: (
    value: Required extends true ? number : number | undefined,
  ) => boolean | string | Promise<string | boolean>;
  theme?: PartialDeep<Theme<NumberTheme>>;
};

type NumberTheme = {
  i18n: {
    /** Shown when the answer is not a number, or `validate` returns `false`. */
    validationError: string;
    /** Shown when the answer is below `min` and no `max` is set. */
    minError: (min: number) => string;
    /** Shown when the answer is above `max` and no `min` is set. */
    maxError: (max: number) => string;
    /** Shown when the answer is outside `min`..`max`, both set. */
    rangeError: (min: number, max: number) => string;
    /** Shown when the answer is off `step`; `min` is passed only when it is set. */
    stepError: (step: number, min?: number) => string;
  };
};

const numberTheme: NumberTheme = {
  i18n: {
    validationError: 'A valid number must be provided',
    minError: (min) => `Value must be at least ${min}`,
    maxError: (max) => `Value must be at most ${max}`,
    rangeError: (min, max) => `Value must be between ${min} and ${max}`,
    stepError: (step, min) =>
      `Value must be a multiple of ${step}${min == null ? '' : ` starting from ${min}`}`,
  },
};

function validateNumber(
  value: number | undefined,
  {
    min = -Infinity,
    max = Infinity,
    step = 1,
  }: Pick<NumberConfig, 'min' | 'max' | 'step'>,
  i18n: NumberTheme['i18n'],
): boolean | string {
  // Non-finite values are rejected too: `Infinity` cannot be typed as a
  // literal, and a decimal that overflows to it (e.g. `1e999`) should not
  // answer with a value the user could never have typed.
  if (value == null || !Number.isFinite(value)) {
    return false;
  } else if (value < min || value > max) {
    // Only name the bounds that are set, the other one is infinite.
    if (max === Infinity) return i18n.minError(min);
    if (min === -Infinity) return i18n.maxError(max);
    return i18n.rangeError(min, max);
  } else if (step !== 'any' && !isStepOf(value, step, min)) {
    return i18n.stepError(step, Number.isFinite(min) ? min : undefined);
  }

  return true;
}

// Inputs that are not plain decimals parse as NaN, so the user sees the usual
// numeric-value error instead of `Number()` quietly parsing a JS literal like
// `0x10` or `Infinity`.
function parseAnswer(input: string): number | undefined {
  if (input === '') return undefined;
  return PLAIN_DECIMAL.test(input) ? Number(input) : Number.NaN;
}

export default createPrompt(
  <Required extends boolean>(
    config: NumberConfig<Required>,
    done: (value: Required extends true ? number : number | undefined) => void,
  ) => {
    const { validate = () => true, required = false } = config;
    const theme = useMemo(
      () => makeTheme<NumberTheme>(numberTheme, config.theme),
      [config.theme],
    );
    const [status, setStatus] = useState<Status>('idle');
    const [value, setValue] = useState<string>(''); // store the input value as string and convert to number on "Enter"

    // Ignore default if not valid.
    const validDefault =
      validateNumber(config.default, config, theme.i18n) === true
        ? config.default?.toString()
        : undefined;
    const [defaultValue, setDefaultValue] = useState<string>(validDefault ?? '');
    const [errorMsg, setError] = useState<string>();

    const prefix = usePrefix({ status, theme });

    const submit = async () => {
      const answer = parseAnswer(value.trim() || defaultValue);
      setStatus('loading');

      let isValid: string | boolean = true;
      if (required || answer != null) {
        isValid = validateNumber(answer, config, theme.i18n);
      }
      // An optional prompt left empty skips the range checks above but
      // still calls validate with `undefined`, so it can reject an empty
      // answer. A failed range check settles without awaiting, so keys
      // typed right after it are not dropped.
      if (isValid === true) {
        isValid = await validate(
          // oxlint-disable-next-line typescript/no-unsafe-type-assertion
          answer as Required extends true ? number : number | undefined,
        );
      }

      if (isValid === true) {
        setValue(String(answer ?? ''));
        setStatus('done');
        // oxlint-disable-next-line typescript/no-unsafe-type-assertion
        done(answer as Required extends true ? number : number | undefined);
      } else {
        setError(isValid || theme.i18n.validationError);
        setStatus('idle');
      }
    };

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
        await submit();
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

    const message = theme.style.message(config.message, status);
    let formattedValue = value;
    if (status === 'done') {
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
        // An empty answer is the cursor's slot while the prompt takes input.
        // Once settled, pass no part so no slot trails the line.
        answer:
          status === 'done' && stripVTControlCharacters(formattedValue) === ''
            ? undefined
            : formattedValue,
      }),
      error,
    ];
  },
);
