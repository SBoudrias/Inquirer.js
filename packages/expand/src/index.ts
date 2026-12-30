import {
  createPrompt,
  useMemo,
  useState,
  useKeypress,
  usePrefix,
  matchKeypress,
  makeTheme,
  Separator,
} from '@inquirer/core';
import type { Theme, Status, KeySpec } from '@inquirer/core';
import type { PartialDeep } from '@inquirer/type';
import { stripVTControlCharacters, styleText } from 'node:util';

// The prompt's own key, declared once: the match reads this spec. A choice
// key stays the letter a user types and confirms with Enter.
const ownKeys = {
  enter: { name: 'enter', ctrl: 'any' },
} as const satisfies Record<string, KeySpec>;

type Key =
  | 'a'
  | 'b'
  | 'c'
  | 'd'
  | 'e'
  | 'f'
  | 'g'
  // | 'h' // Help is excluded since it's a reserved key
  | 'i'
  | 'j'
  | 'k'
  | 'l'
  | 'm'
  | 'n'
  | 'o'
  | 'p'
  | 'q'
  | 'r'
  | 's'
  | 't'
  | 'u'
  | 'v'
  | 'w'
  | 'x'
  | 'y'
  | 'z'
  | '0'
  | '1'
  | '2'
  | '3'
  | '4'
  | '5'
  | '6'
  | '7'
  | '8'
  | '9';

type Choice<Value> =
  | { key: Key; value: Value }
  | { key: Key; name: string; value: Value };

type NormalizedChoice<Value> = {
  value: Value;
  name: string;
  key: Key;
};

type ExpandConfig<Value = string> = {
  message: string;
  choices: readonly (
    | Separator
    | { key: Key; name: Value & string; value?: never }
    | Choice<Value>
  )[];
  default?: Key | 'h';
  expanded?: boolean;
  theme?: PartialDeep<Theme>;
};

function normalizeChoices<Value>(
  choices: readonly (
    | Separator
    | { key: Key; name: Value & string; value?: never }
    | Choice<Value>
  )[],
): (Separator | NormalizedChoice<Value>)[] {
  return choices.map((choice) => {
    if (Separator.isSeparator(choice)) {
      return choice;
    }

    const name: string = 'name' in choice ? choice.name : String(choice.value);
    const value = 'value' in choice ? choice.value : name;
    return {
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion
      value: value as Value,
      name,
      key: choice.key,
    };
  });
}

const helpChoice = {
  key: 'h',
  name: 'Help, list all options',
  value: undefined,
};

const expand = createPrompt(
  <const Value>(config: ExpandConfig<Value>, done: (value: Value) => void) => {
    // A styled default key is matched and shown on its visible text, like the
    // choice keys it points at, in the same canonical form the keys normalize to.
    const defaultKey = stripVTControlCharacters(config.default ?? 'h').normalize();
    const choices = useMemo(() => normalizeChoices(config.choices), [config.choices]);
    const [status, setStatus] = useState<Status>('idle');
    const [value, setValue] = useState<string>('');
    const [expanded, setExpanded] = useState<boolean>(config.expanded ?? false);
    const [errorMsg, setError] = useState<string>();
    const theme = useMemo(() => makeTheme(config.theme), [config.theme]);
    const prefix = usePrefix({ theme, status });

    useKeypress((event, rl) => {
      if (matchKeypress(event, ownKeys.enter)) {
        const answer = (value.trim() || defaultKey).toLowerCase().normalize();
        if (answer === 'h' && !expanded) {
          // The line event cleared readline's line, but the typed "h" would
          // stay displayed; clear it so the next keystroke starts fresh.
          setValue('');
          setExpanded(true);
        } else {
          // The user types the key they read, so a styled key is compared on
          // its visible text, in the same canonical form; its escape sequences
          // stay on the listed line.
          const selectedChoice = choices.find(
            (choice): choice is NormalizedChoice<Value> =>
              !Separator.isSeparator(choice) &&
              stripVTControlCharacters(choice.key).normalize() === answer,
          );
          if (selectedChoice) {
            setStatus('done');
            // Set the value as we might've selected the default one.
            setValue(answer);
            done(selectedChoice.value);
          } else if (value === '') {
            setError('Please input a value');
          } else {
            // The line event cleared readline's line; restore the rejected input
            // so the user can fix it instead of retyping it.
            rl.write(value);
            setError(`"${styleText('red', value)}" isn't an available option`);
          }
        }
      } else {
        setValue(rl.line);
        setError(undefined);
      }
    });

    const message = theme.style.message(config.message, status);

    if (status === 'done') {
      // If the prompt is done, it's safe to assume there is a selected value.
      const selectedChoice = choices.find(
        (choice): choice is NormalizedChoice<Value> =>
          !Separator.isSeparator(choice) &&
          stripVTControlCharacters(choice.key).normalize() ===
            value.toLowerCase().normalize(),
      )!;
      return theme.style.statusLine({
        prefix,
        message,
        answer: theme.style.answer(selectedChoice.name),
      });
    }

    const allChoices = expanded ? choices : [...choices, helpChoice];

    // Collapsed display style
    let longChoices = '';
    let shortChoices = allChoices
      .map((choice) => {
        if (Separator.isSeparator(choice)) return '';

        // The default letter is shown uppercased, which only reads right on
        // the key's visible text: uppercasing escape sequences corrupts them.
        const key = stripVTControlCharacters(choice.key).normalize();
        if (key === defaultKey) {
          return key.toUpperCase();
        }

        return choice.key;
      })
      .join('');
    shortChoices = ` ${theme.style.defaultAnswer(shortChoices)}`;

    // Expanded display style
    if (expanded) {
      shortChoices = '';
      longChoices = allChoices
        .map((choice) => {
          if (Separator.isSeparator(choice)) {
            return ` ${choice.separator}`;
          }

          const line = `  ${choice.key}) ${choice.name}`;
          if (
            stripVTControlCharacters(choice.key).normalize() ===
            value.trim().toLowerCase().normalize()
          ) {
            return theme.style.highlight(line);
          }

          return line;
        })
        .join('\n');
    }

    let helpTip = '';
    const currentOption = choices.find(
      (choice): choice is NormalizedChoice<Value> =>
        !Separator.isSeparator(choice) &&
        stripVTControlCharacters(choice.key).normalize() ===
          value.trim().toLowerCase().normalize(),
    );
    if (currentOption) {
      helpTip = `${styleText('cyan', '>>')} ${currentOption.name}`;
    }

    let error = '';
    if (errorMsg) {
      error = theme.style.error(errorMsg);
    }

    return [
      theme.style.statusLine({
        prefix,
        message,
        defaultValue: shortChoices === '' ? undefined : shortChoices.trim(),
        answer: value,
      }),
      [longChoices, helpTip, error].filter(Boolean).join('\n'),
    ];
  },
);

export default expand;
export { Separator } from '@inquirer/core';
