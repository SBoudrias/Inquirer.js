import {
  createPrompt,
  useMemo,
  useState,
  useKeypress,
  usePrefix,
  isDownKey,
  isEnterKey,
  isUpKey,
  Separator,
  makeTheme,
  type Theme,
  type Status,
} from '@inquirer/core';
import {
  nextCyclicIndex,
  normalizeChoice,
  useChoiceBounds,
  type Choice as BaseChoice,
  type NormalizedChoice as BaseNormalizedChoice,
} from '@inquirer/list-utils';
import type { PartialDeep } from '@inquirer/type';
import { styleText } from 'node:util';

const numberRegex = /^\d+$/;

type RawlistTheme = {
  style: {
    description: (text: string) => string;
  };
};

const rawlistTheme: RawlistTheme = {
  style: {
    description: (text: string) => styleText('cyan', text),
  },
};

type RawlistExtra = {
  key?: string;
};

type Choice<Value> = BaseChoice<Value> & RawlistExtra;

type NormalizedChoice<Value> = BaseNormalizedChoice<Value> & {
  key: string;
};

type RawlistConfig<Value> = {
  message: string;
  choices: ReadonlyArray<Value | Choice<Value> | Separator>;
  loop?: boolean;
  theme?: PartialDeep<Theme<RawlistTheme>>;
  default?: NoInfer<Value>;
};

function isSelectableChoice<T>(
  choice: undefined | Separator | NormalizedChoice<T>,
): choice is NormalizedChoice<T> {
  return choice != null && !Separator.isSeparator(choice);
}

function normalizeChoices<Value>(
  choices: ReadonlyArray<Value | Choice<Value> | Separator>,
): Array<NormalizedChoice<Value> | Separator> {
  let index = 0;
  return choices.map((choice) => {
    const normalized = normalizeChoice<Value, RawlistExtra>(choice);
    if (Separator.isSeparator(normalized)) return normalized;

    index += 1;
    return {
      ...normalized,
      key: normalized.key ?? String(index),
    };
  });
}

function getSelectedChoice<Value>(
  input: string,
  choices: ReadonlyArray<Separator | NormalizedChoice<Value>>,
): [NormalizedChoice<Value>, number] | [undefined, undefined] {
  let selectedChoice: NormalizedChoice<Value> | undefined;
  const selectableChoices = choices.filter(isSelectableChoice);

  // First, try to match by custom key (exact match, then ignoring surrounding whitespace)
  const trimmedInput = input.trim();
  selectedChoice = selectableChoices.find(
    (choice) => choice.key === input || choice.key === trimmedInput,
  );

  // If no custom key match and input is numeric, try 1-based index
  if (!selectedChoice && numberRegex.test(trimmedInput)) {
    const answer = Number.parseInt(trimmedInput, 10) - 1;
    selectedChoice = selectableChoices[answer];
  }

  return selectedChoice
    ? [selectedChoice, choices.indexOf(selectedChoice)]
    : [undefined, undefined];
}

export default createPrompt(
  <const Value>(config: RawlistConfig<Value>, done: (value: Value) => void) => {
    const { loop = true } = config;
    const choices = useMemo(() => normalizeChoices(config.choices), [config.choices]);
    const [status, setStatus] = useState<Status>('idle');
    const [value, setValue] = useState<string>(() => {
      const defaultChoice =
        config.default === undefined
          ? undefined
          : choices.find(
              (choice): choice is NormalizedChoice<Value> =>
                isSelectableChoice(choice) && choice.value === config.default,
            );
      return defaultChoice?.key ?? '';
    });
    const [errorMsg, setError] = useState<string>();
    const theme = makeTheme(rawlistTheme, config.theme);
    const { keybindings } = theme;
    const prefix = usePrefix({ status, theme });

    const bounds = useChoiceBounds(choices, isSelectableChoice, 'rawlist');

    useKeypress((key, rl) => {
      if (isEnterKey(key)) {
        const [selectedChoice] = getSelectedChoice(value, choices);

        if (isSelectableChoice(selectedChoice)) {
          setValue(selectedChoice.short);
          setStatus('done');
          done(selectedChoice.value);
        } else if (value === '') {
          setError('Please input a value');
        } else {
          // The line event cleared readline's line; restore the rejected input
          // so the user can fix it instead of retyping it.
          rl.write(value);
          setError(`"${styleText('red', value)}" isn't an available option`);
        }
      } else if (isUpKey(key, keybindings) || isDownKey(key, keybindings)) {
        // An arrow pick rewrites the displayed key while readline's line was
        // cleared by the clearLine below; write the shown key back so the
        // next keystroke edits it instead of replacing it.
        const lineHadInput = rl.line !== '';
        rl.clearLine(0);

        const [selectedChoice, active] = getSelectedChoice(value, choices);
        if (!selectedChoice) {
          const firstChoice = isDownKey(key, keybindings)
            ? choices.find(isSelectableChoice)!
            : choices.findLast(isSelectableChoice)!;
          setValue(firstChoice.key);
          rl.write(firstChoice.key);
        } else if (
          loop ||
          (isUpKey(key, keybindings) && active !== bounds.first) ||
          (isDownKey(key, keybindings) && active !== bounds.last)
        ) {
          const next = nextCyclicIndex(
            choices,
            active,
            isUpKey(key, keybindings) ? -1 : 1,
            isSelectableChoice,
          );
          const nextChoice = choices[next];
          if (isSelectableChoice(nextChoice)) {
            setValue(nextChoice.key);
            rl.write(nextChoice.key);
          }
        } else if (lineHadInput) {
          // Stopped at the edge: the typed input stays displayed, so restore
          // the line the clearLine above emptied.
          rl.write(value);
        }
      } else {
        setValue(rl.line);
        setError(undefined);
      }
    });

    const message = theme.style.message(config.message, status);

    if (status === 'done') {
      return `${prefix} ${message} ${theme.style.answer(value)}`;
    }

    const [selectedChoice] = getSelectedChoice(value, choices);
    const choicesStr = choices
      .map((choice) => {
        if (Separator.isSeparator(choice)) {
          return ` ${choice.separator}`;
        }

        const line = `  ${choice.key}) ${choice.name}`;

        if (selectedChoice && choice.key === selectedChoice.key) {
          return theme.style.highlight(line);
        }

        return line;
      })
      .join('\n');

    let error = '';
    if (errorMsg) {
      error = theme.style.error(errorMsg);
    }

    let description = '';
    if (!errorMsg && selectedChoice?.description) {
      description = theme.style.description(selectedChoice.description);
    }

    return [
      `${prefix} ${message} ${value}`,
      [choicesStr, error, description].filter(Boolean).join('\n'),
    ];
  },
);

export { Separator } from '@inquirer/core';
