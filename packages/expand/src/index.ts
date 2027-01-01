import {
  createPrompt,
  useMemo,
  useState,
  useKeypress,
  usePrefix,
  isEnterKey,
  makeTheme,
  Separator,
} from '@inquirer/core';
import type { Theme, Status } from '@inquirer/core';
import type { PartialDeep } from '@inquirer/type';
import { stripVTControlCharacters, styleText } from 'node:util';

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

type ExpandTheme = {
  i18n: {
    emptyError: string;
    invalidChoice: (value: string) => string;
  };
};

const expandTheme: ExpandTheme = {
  i18n: {
    emptyError: 'A key must be entered',
    invalidChoice: (value: string) => `No option has the key "${value}"`,
  },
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
  theme?: PartialDeep<Theme<ExpandTheme>>;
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

// The `h` key of the collapsed line. Only its key is ever shown: the expanded
// list leaves it out, since it is already open.
const helpChoice = { key: 'h' };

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
    const theme = useMemo(
      () => makeTheme<ExpandTheme>(expandTheme, config.theme),
      [config.theme],
    );
    const prefix = usePrefix({ theme, status });

    useKeypress((event, rl) => {
      if (isEnterKey(event)) {
        // Readline keeps its line: a rejected answer stays there to be fixed.
        event.preventDefault();
        const answer = (value.trim() || defaultKey).toLowerCase().normalize();
        if (answer === 'h' && !expanded) {
          // The help is shown: clear the typed "h" so the next keystroke
          // starts fresh.
          rl.clearLine(0);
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
          } else {
            setError(
              value === ''
                ? theme.i18n.emptyError
                : theme.i18n.invalidChoice(styleText('red', value)),
            );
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

    // Collapsed display style
    let longChoices = '';
    let shortChoices = [...choices, helpChoice]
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
      longChoices = choices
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
