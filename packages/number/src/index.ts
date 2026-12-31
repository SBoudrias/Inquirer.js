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
  theme?: PartialDeep<Theme>;
};

function validateNumber(
  value: number | undefined,
  {
    min,
    max,
    step,
  }: {
    min: number;
    max: number;
    step: number | 'any';
  },
): boolean | string {
  // Non-finite values are rejected too: `Infinity` cannot be typed as a
  // literal, and a decimal that overflows to it (e.g. `1e999`) should not
  // answer with a value the user could never have typed.
  if (value == null || !Number.isFinite(value)) {
    return false;
  } else if (value < min || value > max) {
    // Only name the bounds that are set, the other one is infinite.
    if (max === Infinity) return `Value must be at least ${min}`;
    if (min === -Infinity) return `Value must be at most ${max}`;
    return `Value must be between ${min} and ${max}`;
  } else if (step !== 'any' && !isStepOf(value, step, min)) {
    return `Value must be a multiple of ${step}${Number.isFinite(min) ? ` starting from ${min}` : ''}`;
  }

  return true;
}

function normalizeConfig<Required extends boolean>(config: NumberConfig<Required>) {
  const {
    validate = () => true,
    min = -Infinity,
    max = Infinity,
    step = 1,
    required = false,
  } = config;

  // Ignore default if not valid.
  const defaultValue =
    validateNumber(config.default, { min, max, step }) === true
      ? (config.default?.toString() ?? '')
      : '';

  return { validate, min, max, step, required, defaultValue };
}

type NormalizedConfig<Required extends boolean> = ReturnType<
  typeof normalizeConfig<Required>
>;

// Inputs that are not plain decimals parse as NaN, so the user sees the usual
// numeric-value error instead of `Number()` quietly parsing a JS literal like
// `0x10` or `Infinity`.
function parseAnswer(input: string): number | undefined {
  if (input === '') return undefined;
  return PLAIN_DECIMAL.test(input) ? Number(input) : Number.NaN;
}

async function checkAnswer<Required extends boolean>(
  answer: number | undefined,
  { required, min, max, step, validate }: NormalizedConfig<Required>,
): Promise<boolean | string> {
  if (required || answer != null) {
    const isValid = validateNumber(answer, { min, max, step });
    if (isValid !== true) return isValid;
  }

  // An optional prompt left empty skips the range checks above but still
  // calls validate with `undefined`, so it can reject an empty answer.
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion
  return validate(answer as Required extends true ? number : number | undefined);
}

export default createPrompt(
  <Required extends boolean>(
    config: NumberConfig<Required>,
    done: (value: Required extends true ? number : number | undefined) => void,
  ) => {
    const normalized = normalizeConfig(config);
    const theme = useMemo(() => makeTheme(config.theme), [config.theme]);
    const [status, setStatus] = useState<Status>('idle');
    const [value, setValue] = useState<string>(''); // store the input value as string and convert to number on "Enter"
    const [defaultValue, setDefaultValue] = useState<string>(normalized.defaultValue);
    const [errorMsg, setError] = useState<string>();

    const prefix = usePrefix({ status, theme });

    useKeypress(async (key, rl) => {
      // Ignore keypress while our prompt is doing other processing.
      if (status !== 'idle') {
        return;
      }

      if (isEnterKey(key)) {
        const answer = parseAnswer(value.trim() || defaultValue);
        setStatus('loading');

        const isValid = await checkAnswer(answer, normalized);
        if (isValid === true) {
          setValue(String(answer ?? ''));
          setStatus('done');
          // oxlint-disable-next-line typescript/no-unsafe-type-assertion
          done(answer as Required extends true ? number : number | undefined);
        } else {
          // Keys pressed while validating were ignored, but readline still added them to its line.
          // Reset the readline line value to the previous value. On line event, the value
          // get cleared, forcing the user to re-enter the value instead of fixing it.
          rl.clearLine(0);
          rl.write(value);
          setError(isValid || 'You must provide a valid numeric value');
          setStatus('idle');
        }
      } else if (isBackspaceKey(key) && !value) {
        if (defaultValue !== '') {
          setDefaultValue('');
          setError(undefined);
        }
      } else if (isTabKey(key)) {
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
