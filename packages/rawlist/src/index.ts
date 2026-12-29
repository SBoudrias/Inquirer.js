import {
  createPrompt,
  useMemo,
  useState,
  useKeypress,
  useVimNavigation,
  resolveVimMotion,
  usePrefix,
  isDownKey,
  isEnterKey,
  isUpKey,
  Separator,
  makeTheme,
  ValidationError,
} from '@inquirer/core';
import type { Theme, Status } from '@inquirer/core';
import type { PartialDeep } from '@inquirer/type';
import { stripVTControlCharacters, styleText } from 'node:util';

const numberRegex = /^\d+$/;

type RawlistTheme = {
  style: {
    disabled: (text: string) => string;
    description: (text: string) => string;
  };
  i18n: { disabledError: string };
};

const rawlistTheme: RawlistTheme = {
  style: {
    disabled: (text: string) => styleText('dim', text),
    description: (text: string) => styleText('cyan', text),
  },
  i18n: { disabledError: 'This option is disabled and cannot be selected.' },
};

type Choice<Value> = {
  value: Value;
  name?: string;
  short?: string;
  key?: string;
  description?: string;
  disabled?: boolean | string;
  type?: never;
};

type NormalizedChoice<Value> = {
  value: Value;
  name: string;
  short: string;
  key: string;
  description?: string;
  disabled: boolean | string;
};

type RawlistConfig<Value> = {
  message: string;
  choices: ReadonlyArray<Value | Choice<Value> | Separator>;
  loop?: boolean;
  theme?: PartialDeep<Theme<RawlistTheme>>;
  default?: NoInfer<Value>;
};

function isNavigableChoice<T>(
  choice: undefined | Separator | NormalizedChoice<T>,
): choice is NormalizedChoice<T> {
  return choice != null && !Separator.isSeparator(choice);
}

function isSelectableChoice<T>(
  choice: undefined | Separator | NormalizedChoice<T>,
): choice is NormalizedChoice<T> {
  return isNavigableChoice(choice) && !choice.disabled;
}

function normalizeChoices<Value>(
  choices: ReadonlyArray<Value | Choice<Value> | Separator>,
): Array<NormalizedChoice<Value> | Separator> {
  let index = 0;
  return choices.map((choice) => {
    if (Separator.isSeparator(choice)) return choice;

    index += 1;
    if (typeof choice !== 'object' || choice === null || !('value' in choice)) {
      const name = String(choice);
      return {
        value: choice,
        name,
        short: name,
        key: String(index),
        disabled: false,
      };
    }

    const name = choice.name ?? String(choice.value);
    const normalizedChoice: NormalizedChoice<Value> = {
      value: choice.value,
      name,
      short: choice.short ?? name,
      key: choice.key ?? String(index),
      disabled: choice.disabled ?? false,
    };

    if (choice.description) {
      normalizedChoice.description = choice.description;
    }

    return normalizedChoice;
  });
}

// The listed line shows the key, so the comparison looks at what the user
// reads: escape sequences are neither typed nor displayed, and NFC-normalizing
// matches a decomposed accent typed at the terminal with the composed key it
// renders.
function visibleKey(value: string): string {
  return stripVTControlCharacters(value).normalize();
}

function getSelectedChoice<Value>(
  input: string,
  choices: ReadonlyArray<Separator | NormalizedChoice<Value>>,
): [NormalizedChoice<Value>, number] | [undefined, undefined] {
  let selectedChoice: NormalizedChoice<Value> | undefined;
  const navigableChoices = choices.filter(isNavigableChoice);

  // Prefer an exact key match, then fall back to matching on the trimmed input.
  const trimmedInput = input.trim();
  selectedChoice =
    navigableChoices.find((choice) => visibleKey(choice.key) === input.normalize()) ??
    navigableChoices.find(
      (choice) => visibleKey(choice.key) === trimmedInput.normalize(),
    );

  // If no custom key match and input is numeric, try 1-based index
  if (!selectedChoice && numberRegex.test(trimmedInput)) {
    const answer = Number.parseInt(trimmedInput, 10) - 1;
    selectedChoice = navigableChoices[answer];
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
      // The input line holds what the user types, so a styled key enters it
      // without its escape sequences.
      return defaultChoice ? stripVTControlCharacters(defaultChoice.key) : '';
    });
    const [errorMsg, setError] = useState<string>();
    const theme = useMemo(() => makeTheme(rawlistTheme, config.theme), [config.theme]);
    const { keybindings } = theme;
    const prefix = usePrefix({ status, theme });

    const bounds = useMemo(() => {
      const first = choices.findIndex(isNavigableChoice);
      const last = choices.findLastIndex(isNavigableChoice);

      if (!choices.some(isSelectableChoice)) {
        throw new ValidationError(
          '[rawlist prompt] No selectable choices. All choices are disabled.',
        );
      }

      return { first, last };
    }, [choices]);

    const parseVimMotion = useVimNavigation(keybindings, { allowCount: false });

    useKeypress((key, rl) => {
      // A choice key always wins over the gg/G motions: when a choice is
      // picked with `g` or `G`, the keypress is typed input and must reach
      // the line instead of starting a jump.
      const typedChar =
        key.name === 'g' && !key.ctrl ? (key.shift ? 'G' : 'g') : undefined;
      const collidesWithChoiceKey =
        typedChar !== undefined &&
        choices.some((choice) => isSelectableChoice(choice) && choice.key === typedChar);

      const vimMotion = collidesWithChoiceKey ? null : parseVimMotion(key);
      if (vimMotion) {
        if (vimMotion.type === 'pending') {
          if (rl.line.endsWith('g')) {
            const previousLine = rl.line.slice(0, -1);
            rl.clearLine(0);
            if (previousLine) {
              rl.write(previousLine);
            }
          }
          return;
        }

        rl.clearLine(0);
        const [, active] = getSelectedChoice(value, choices);
        const nextChoice =
          choices[resolveVimMotion(choices, active ?? -1, vimMotion, isSelectableChoice)];
        if (isSelectableChoice(nextChoice)) {
          setValue(nextChoice.key);
          setError(undefined);
          rl.write(nextChoice.key);
        }
        return;
      }
      if (isEnterKey(key)) {
        const [selectedChoice] = getSelectedChoice(value, choices);

        if (selectedChoice != null) {
          if (selectedChoice.disabled) {
            setValue('');
            setError(theme.i18n.disabledError);
          } else {
            setValue(selectedChoice.short);
            setStatus('done');
            done(selectedChoice.value);
          }
        } else if (value === '') {
          setError('Please input a value');
        } else {
          // The line event cleared readline's line; restore the rejected input
          // so the user can fix it instead of retyping it.
          rl.write(value);
          setError(`"${styleText('red', value)}" isn't an available option`);
        }
      } else if (isUpKey(key, keybindings) || isDownKey(key, keybindings)) {
        setError(undefined);

        // Look the new key up first: readline's line is only rewritten when
        // the key changes. Clearing it for the same text (an arrow stopped at
        // the edge, a repeated key) would move the cursor to the end of the
        // typed input. The key stored in the value and written to the line is
        // the plain one the user reads: the styling stays on the listed line.
        let nextKey;
        const [selectedChoice, active] = getSelectedChoice(value, choices);
        if (!selectedChoice) {
          const firstChoice = isDownKey(key, keybindings)
            ? choices.find(isNavigableChoice)!
            : choices.findLast(isNavigableChoice)!;
          nextKey = stripVTControlCharacters(firstChoice.key);
        } else if (
          loop ||
          (isUpKey(key, keybindings) && active !== bounds.first) ||
          (isDownKey(key, keybindings) && active !== bounds.last)
        ) {
          const offset = isUpKey(key, keybindings) ? -1 : 1;
          let next = active;
          let nextChoice: NormalizedChoice<Value> | Separator | undefined;
          do {
            next = (next + offset + choices.length) % choices.length;
            nextChoice = choices[next];
          } while (!isNavigableChoice(nextChoice));
          nextKey = stripVTControlCharacters(nextChoice.key);
        }

        const target = nextKey ?? value;
        if (nextKey !== undefined) {
          setValue(nextKey);
        }
        // Write the shown key back so the next keystroke edits it instead of
        // replacing it. Readline can also change its own line on an arrow
        // (history recall, vim/emacs bindings): rewrite it to the shown key
        // when it drifted. When it didn't, leave the line and the cursor alone.
        if (rl.line !== target) {
          rl.clearLine(0);
          rl.write(target);
        }
      } else {
        setValue(rl.line);
        setError(undefined);
      }
    });

    const message = theme.style.message(config.message, status);

    if (status === 'done') {
      return theme.style.statusLine({
        prefix,
        message,
        answer: theme.style.answer(value),
      });
    }

    const [selectedChoice] = getSelectedChoice(value, choices);
    const choicesStr = choices
      .map((choice) => {
        if (Separator.isSeparator(choice)) {
          return ` ${choice.separator}`;
        }

        const line = `  ${choice.key}) ${choice.name}`;

        if (choice.disabled) {
          const disabledLabel =
            typeof choice.disabled === 'string' ? choice.disabled : '(disabled)';
          return theme.style.disabled(`${line} ${disabledLabel}`);
        }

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
      theme.style.statusLine({
        prefix,
        message,
        answer: value,
      }),
      [choicesStr, error, description].filter(Boolean).join('\n'),
    ];
  },
);

export { Separator } from '@inquirer/core';
