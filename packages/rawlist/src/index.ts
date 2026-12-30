import {
  createPrompt,
  useMemo,
  useState,
  useKeypress,
  usePrefix,
  matchKeypress,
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

// The vim `j`/`k` motions fire on every keystroke of a typed key, so a choice
// key that holds a `j` or `k` anywhere (readline reports `J` and `K` as `j`
// and `k` too) collides with the motion.
const vimMotionRegex = /[jk]/i;

function overlapsVimMotion(key: string): boolean {
  return vimMotionRegex.test(visibleKey(key));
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
    // When a choice key holds `j` or `k`, the vim motions would steal the
    // letters that pick that choice: letters are keys in this list and the
    // arrows and emacs chords still navigate.
    const keybindings = useMemo(
      () =>
        choices.some(
          (choice) => isNavigableChoice(choice) && overlapsVimMotion(choice.key),
        )
          ? theme.keybindings.filter((binding) => binding !== 'vim')
          : theme.keybindings,
      [choices, theme.keybindings],
    );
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

    useKeypress((key, rl) => {
      // `theme.keybindings` adds vim's k/j and emacs' ctrl+p/ctrl+n to the arrows.
      const up =
        matchKeypress(key, 'up') ||
        (keybindings.includes('vim') && matchKeypress(key, 'k')) ||
        (keybindings.includes('emacs') && matchKeypress(key, 'ctrl+p'));
      const down =
        matchKeypress(key, 'down') ||
        (keybindings.includes('vim') && matchKeypress(key, 'j')) ||
        (keybindings.includes('emacs') && matchKeypress(key, 'ctrl+n'));

      if (matchKeypress(key, 'enter')) {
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
      } else if (up || down) {
        setError(undefined);

        // Look the new key up first: readline's line is only rewritten when
        // the key changes. Clearing it for the same text (an arrow stopped at
        // the edge, a repeated key) would move the cursor to the end of the
        // typed input. The key stored in the value and written to the line is
        // the plain one the user reads: the styling stays on the listed line.
        let nextKey;
        const [selectedChoice, active] = getSelectedChoice(value, choices);
        if (!selectedChoice) {
          const firstChoice = down
            ? choices.find(isNavigableChoice)!
            : choices.findLast(isNavigableChoice)!;
          nextKey = stripVTControlCharacters(firstChoice.key);
        } else if (
          loop ||
          (up && active !== bounds.first) ||
          (down && active !== bounds.last)
        ) {
          const offset = up ? -1 : 1;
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
