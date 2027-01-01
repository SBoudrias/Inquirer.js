import {
  createPrompt,
  useMemo,
  useState,
  useKeypress,
  usePrefix,
  useRef,
  useEffect,
  isEnterKey,
  isUpKey,
  isDownKey,
  isNumberKey,
  matchKeypress,
  Separator,
  ValidationError,
  makeTheme,
} from '@inquirer/core';
import type { Theme, Status, KeypressEvent } from '@inquirer/core';
import { useListPrompt } from '@inquirer/core/list';
import type { Choice } from '@inquirer/core/list';
import { cursorHide } from '@inquirer/ansi';
import type { PartialDeep, PositiveInteger } from '@inquirer/type';
import { stripVTControlCharacters, styleText } from 'node:util';
import figures from '@inquirer/figures';

// Only treat the typed line as a numeric index when it's plain digits from
// start to finish, so JS-numeric forms like `2e1` or `0x2` don't jump the
// cursor to a bogus index.
const numberLineRegex = /^\d+$/;

// The 0-based choice index the typed line points to, or `undefined` when the
// line isn't a 1-based index into the list: past the last index (e.g. "2025"
// in a list of years) or below the first ("0") searches the names instead.
function indexFromLine(line: string, count: number): number | undefined {
  if (!numberLineRegex.test(line)) {
    return undefined;
  }

  const position = Number(line);
  return position >= 1 && position <= count ? position - 1 : undefined;
}

// The first selectable choice whose name starts with the search term. Both
// sides are normalized so a decomposed accent typed at the terminal still
// matches the composed form in a choice name (and vice versa).
function findByPrefix<Item extends { name: string; isSelectable: () => boolean }>(
  choices: ReadonlyArray<Item>,
  line: string,
): Item | undefined {
  const searchTerm = line.toLowerCase().normalize();
  return choices.find(
    (choice) =>
      choice.isSelectable() &&
      stripVTControlCharacters(choice.name)
        .toLowerCase()
        .normalize()
        .startsWith(searchTerm),
  );
}

// How long the type-ahead keeps what was typed: a key within this delay adds
// to the search, a later one starts a new search.
const typeAheadDelay = 700;

// The character a key types, or `undefined` for a key that types nothing:
// a ctrl shortcut, or a sequence holding a control character (the escape
// sequences of arrows, function keys and alt+key, tab, backspace, enter).
function typedCharacter(key: KeypressEvent): string | undefined {
  if (key.ctrl || !key.sequence || /\p{Cc}/u.test(key.sequence)) {
    return undefined;
  }
  return key.sequence;
}

type SelectTheme = {
  icon: { cursor: string };
  style: {
    disabled: (text: string) => string;
    description: (text: string) => string;
  };
  i18n: { disabledError: string };
  indexMode: 'hidden' | 'number';
};

const selectTheme: SelectTheme = {
  icon: { cursor: figures.pointer },
  style: {
    disabled: (text: string) => styleText('dim', text),
    description: (text: string) => styleText('cyan', text),
  },
  i18n: { disabledError: 'This option is disabled and cannot be selected.' },
  indexMode: 'hidden',
};

type SelectConfig<Value, PageSize extends number = number> = {
  message: string;
  choices: ReadonlyArray<Value | Choice<Value> | Separator>;
  pageSize?: PositiveInteger<PageSize>;
  loop?: boolean;
  default?: NoInfer<Value>;
  theme?: PartialDeep<Theme<SelectTheme>>;
};

export default createPrompt(
  <const Value, PageSize extends number = number>(
    config: SelectConfig<Value, PageSize>,
    done: (value: Value) => void,
  ) => {
    const { loop = true, pageSize = 7 } = config;
    const theme = useMemo(
      () => makeTheme<SelectTheme>(selectTheme, config.theme),
      [config.theme],
    );
    const { keybindings } = theme;
    const [status, setStatus] = useState<Status>('idle');
    const prefix = usePrefix({ status, theme });
    const searchTimeoutRef = useRef<ReturnType<typeof setTimeout>>();
    // The type-ahead: what was typed since the last pause, a 1-based index or
    // the start of a choice name. Select keeps it here rather than in
    // readline's line, which stays empty: every key is kept from readline.
    const typed = useRef('');

    // Vim keybindings (j/k) conflict with typing those letters in search.
    const searchEnabled = !keybindings.includes('vim');

    const { choices, active, page } = useListPrompt({
      choices: config.choices,
      pageSize,
      loop,
      initialActive: (list) =>
        'default' in config
          ? list.find((item) => item.isSelectable() && item.value === config.default)
          : undefined,
      renderItem({ item, choiceIndex, isActive }) {
        if (Separator.isSeparator(item)) {
          return ` ${item.separator}`;
        }

        const cursor = isActive ? theme.icon.cursor : ' ';
        const indexLabel = theme.indexMode === 'number' ? `${choiceIndex + 1}. ` : '';

        if (item.disabled) {
          const disabledLabel =
            typeof item.disabled === 'string' ? item.disabled : '(disabled)';
          const disabledCursor = isActive ? theme.icon.cursor : '-';
          return theme.style.disabled(
            `${disabledCursor} ${indexLabel}${item.name} ${disabledLabel}`,
          );
        }

        const color = isActive ? theme.style.highlight : (x: string) => x;
        return color(`${cursor} ${indexLabel}${item.name}`);
      },
    });

    if (!active) {
      throw new ValidationError(
        '[select prompt] No selectable choices. All choices are disabled.',
      );
    }

    const [errorMsg, setError] = useState<string>();

    // A typed character extends the type-ahead: digits that make a 1-based
    // index move the cursor there, anything else searches the names.
    const typeAhead = (key: KeypressEvent, character: string) => {
      typed.current += character;
      const index = indexFromLine(typed.current, choices.length);
      if (isNumberKey(key) && index !== undefined) {
        const item = choices[index];
        if (item?.isSelectable()) {
          item.setActive();
        }
      } else if (searchEnabled) {
        findByPrefix(choices, typed.current)?.setActive();
      } else {
        // With search off, a typed letter would stay in the type-ahead and
        // block the number keys after it.
        typed.current = '';
      }
    };

    useKeypress((key) => {
      // Select handles every key itself, so readline's line stays empty: all
      // but Ctrl+D and Escape, which end the input.
      if (!matchKeypress(key, 'ctrl+d') && !matchKeypress(key, 'escape')) {
        key.preventDefault();
      }

      if (errorMsg) {
        setError(undefined);
      }

      const character = typedCharacter(key);
      if (isEnterKey(key)) {
        typed.current = '';
        if (!active.isSelectable()) {
          setError(theme.i18n.disabledError);
        } else {
          setStatus('done');
          done(active.value);
        }
      } else if (isUpKey(key, keybindings) || isDownKey(key, keybindings)) {
        // Checked before the typed character: vim's j/k move, they don't search.
        typed.current = '';
        if (isUpKey(key, keybindings)) {
          active.prev().setActive();
        } else {
          active.next().setActive();
        }
      } else if (character !== undefined) {
        typeAhead(key, character);
      } else {
        // A key that types nothing (backspace, left/right, escape) ends the
        // type-ahead: the next character starts a new search.
        typed.current = '';
      }

      // A pause ends the type-ahead too: each typed character restarts the
      // delay. After a key that ended it, a pending timer only empties an
      // already empty type-ahead, and the next character clears it first.
      if (typed.current !== '') {
        clearTimeout(searchTimeoutRef.current);
        searchTimeoutRef.current = setTimeout(() => {
          typed.current = '';
        }, typeAheadDelay);
      }
    });

    useEffect(
      () => () => {
        clearTimeout(searchTimeoutRef.current);
      },
      [],
    );

    const message = theme.style.message(config.message, status);

    const helpLine = theme.style.keysHelpTip([
      ['↑↓', 'navigate'],
      ['⏎', 'select'],
    ]);

    if (status === 'done') {
      return theme.style.statusLine({
        prefix,
        message,
        answer: theme.style.answer(active.short),
      });
    }

    const lines = [
      theme.style.statusLine({ prefix, message }),
      page,
      ' ',
      active.description ? theme.style.description(active.description) : '',
      errorMsg ? theme.style.error(errorMsg) : '',
      helpLine,
    ]
      .filter(Boolean)
      .join('\n')
      .trimEnd();

    return `${lines}${cursorHide}`;
  },
);

export { Separator } from '@inquirer/core';
