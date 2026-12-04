import {
  createPrompt,
  useState,
  useKeypress,
  useVimNavigation,
  resolveVimMotion,
  usePrefix,
  usePagination,
  useRef,
  useMemo,
  useEffect,
  isBackspaceKey,
  isEnterKey,
  isUpKey,
  isDownKey,
  isNumberKey,
  Separator,
  ValidationError,
  makeTheme,
  type Theme,
  type Status,
} from '@inquirer/core';
import { cursorHide } from '@inquirer/ansi';
import type { PartialDeep } from '@inquirer/type';
import { styleText } from 'node:util';
import figures from '@inquirer/figures';

// Only treat the typed line as a numeric index when it's plain digits from
// start to finish, so JS-numeric forms like `2e1` or `0x2` don't jump the
// cursor to a bogus index.
const numberLineRegex = /^\d+$/;

type SelectTheme = {
  icon: { cursor: string };
  style: {
    disabled: (text: string) => string;
    description: (text: string) => string;
    keysHelpTip: (keys: [key: string, action: string][]) => string | undefined;
  };
  i18n: { disabledError: string };
  indexMode: 'hidden' | 'number';
};

const selectTheme: SelectTheme = {
  icon: { cursor: figures.pointer },
  style: {
    disabled: (text: string) => styleText('dim', text),
    description: (text: string) => styleText('cyan', text),
    keysHelpTip: (keys: [string, string][]) =>
      keys
        .map(([key, action]) => `${styleText('bold', key)} ${styleText('dim', action)}`)
        .join(styleText('dim', ' • ')),
  },
  i18n: { disabledError: 'This option is disabled and cannot be selected.' },
  indexMode: 'hidden',
};

type Choice<Value> = {
  value: Value;
  name?: string;
  description?: string;
  short?: string;
  disabled?: boolean | string;
  type?: never;
};

type NormalizedChoice<Value> = {
  value: Value;
  name: string;
  description?: string;
  short: string;
  disabled: boolean | string;
};

type SelectConfig<Value> = {
  message: string;
  choices: ReadonlyArray<Value | Choice<Value> | Separator>;
  pageSize?: number;
  loop?: boolean;
  default?: NoInfer<Value>;
  theme?: PartialDeep<Theme<SelectTheme>>;
};

function isSelectable<Value>(
  item: NormalizedChoice<Value> | Separator,
): item is NormalizedChoice<Value> {
  return !Separator.isSeparator(item) && !item.disabled;
}

function isNavigable<Value>(
  item: NormalizedChoice<Value> | Separator,
): item is NormalizedChoice<Value> {
  return !Separator.isSeparator(item);
}

function normalizeChoices<Value>(
  choices: ReadonlyArray<Value | Choice<Value> | Separator>,
): Array<NormalizedChoice<Value> | Separator> {
  return choices.map((choice) => {
    if (Separator.isSeparator(choice)) return choice;

    if (typeof choice !== 'object' || choice === null || !('value' in choice)) {
      // It's a raw value (string, number, etc.)
      const name = String(choice);
      return {
        value: choice,
        name,
        short: name,
        disabled: false,
      };
    }

    const name = choice.name ?? String(choice.value);
    const normalizedChoice: NormalizedChoice<Value> = {
      value: choice.value,
      name,
      short: choice.short ?? name,
      disabled: choice.disabled ?? false,
    };

    if (choice.description) {
      normalizedChoice.description = choice.description;
    }

    return normalizedChoice;
  });
}

export default createPrompt(
  <const Value>(config: SelectConfig<Value>, done: (value: Value) => void) => {
    const { loop = true, pageSize = 7 } = config;
    const theme = makeTheme<SelectTheme>(selectTheme, config.theme);
    const { keybindings } = theme;
    const [status, setStatus] = useState<Status>('idle');
    const prefix = usePrefix({ status, theme });
    const searchTimeoutRef = useRef<ReturnType<typeof setTimeout>>();

    // Vim keybindings (j/k) conflict with typing those letters in search.
    const searchEnabled = !keybindings.includes('vim');

    const items = useMemo(() => normalizeChoices(config.choices), [config.choices]);

    const bounds = useMemo(() => {
      const first = items.findIndex(isNavigable);
      const last = items.findLastIndex(isNavigable);

      if (first === -1) {
        throw new ValidationError(
          '[select prompt] No selectable choices. All choices are disabled.',
        );
      }

      return { first, last };
    }, [items]);

    const defaultItemIndex = useMemo(() => {
      if (!('default' in config)) return -1;
      return items.findIndex(
        (item) => isSelectable(item) && item.value === config.default,
      );
    }, [config.default, items]);

    const [active, setActive] = useState(
      defaultItemIndex === -1 ? bounds.first : defaultItemIndex,
    );

    const selectedChoice = items[active];
    if (selectedChoice == null || Separator.isSeparator(selectedChoice)) {
      throw new Error('Active index does not point to a choice');
    }

    const [errorMsg, setError] = useState<string>();
    // Digits jump straight to an item, so they are not collected as counts.
    const parseVimMotion = useVimNavigation(keybindings, { allowCount: false });

    useKeypress((key, rl) => {
      clearTimeout(searchTimeoutRef.current);
      if (errorMsg) {
        setError(undefined);
      }

      const vimMotion = parseVimMotion(key);
      if (vimMotion) {
        rl.clearLine(0);
        if (vimMotion.type !== 'pending') {
          setActive(resolveVimMotion(items, active, vimMotion, isNavigable));
        }
        return;
      }

      if (isEnterKey(key)) {
        if (selectedChoice.disabled) {
          setError(theme.i18n.disabledError);
        } else {
          setStatus('done');
          done(selectedChoice.value);
        }
      } else if (isUpKey(key, keybindings) || isDownKey(key, keybindings)) {
        rl.clearLine(0);
        if (
          loop ||
          (isUpKey(key, keybindings) && active !== bounds.first) ||
          (isDownKey(key, keybindings) && active !== bounds.last)
        ) {
          const offset = isUpKey(key, keybindings) ? -1 : 1;
          let next = active;
          do {
            next = (next + offset + items.length) % items.length;
          } while (!isNavigable(items[next]!));
          setActive(next);
        }
      } else if (isNumberKey(key) && numberLineRegex.test(rl.line)) {
        const selectedIndex = Number(rl.line) - 1;

        // Find the nth item (ignoring separators)
        let selectableIndex = -1;
        const position = items.findIndex((item) => {
          if (Separator.isSeparator(item)) return false;

          selectableIndex++;
          return selectableIndex === selectedIndex;
        });

        const item = items[position];
        if (item != null && isSelectable(item)) {
          setActive(position);
        }

        searchTimeoutRef.current = setTimeout(() => {
          rl.clearLine(0);
        }, 700);
      } else if (isBackspaceKey(key)) {
        rl.clearLine(0);
      } else if (searchEnabled && rl.line !== '') {
        // An empty line matches every choice, so keys that type nothing
        // (left/right, home/end, page up/down, escape) must not search.
        const searchTerm = rl.line.toLowerCase();
        const matchIndex = items.findIndex((item) => {
          if (Separator.isSeparator(item) || !isSelectable(item)) return false;

          return item.name.toLowerCase().startsWith(searchTerm);
        });

        if (matchIndex !== -1) {
          setActive(matchIndex);
        }

        searchTimeoutRef.current = setTimeout(() => {
          rl.clearLine(0);
        }, 700);
      } else {
        // With search off, a typed letter would stay in the line and block number keys.
        rl.clearLine(0);
      }
    });

    useEffect(
      () => () => {
        clearTimeout(searchTimeoutRef.current);
      },
      [],
    );

    const message = theme.style.message(config.message, status);

    const keys: [string, string][] = [
      ['↑↓', 'navigate'],
      ['⏎', 'select'],
    ];
    if (keybindings.includes('vim')) keys.push(['gg/G', 'first/last']);

    const helpLine = theme.style.keysHelpTip(keys);

    let separatorCount = 0;
    const page = usePagination({
      items,
      active,
      renderItem({ item, isActive, index }) {
        if (Separator.isSeparator(item)) {
          separatorCount++;
          return ` ${item.separator}`;
        }

        const cursor = isActive ? theme.icon.cursor : ' ';
        const indexLabel =
          theme.indexMode === 'number' ? `${index + 1 - separatorCount}. ` : '';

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
      pageSize,
      loop,
    });

    if (status === 'done') {
      return [prefix, message, theme.style.answer(selectedChoice.short)]
        .filter(Boolean)
        .join(' ');
    }

    const { description } = selectedChoice;
    const lines = [
      [prefix, message].filter(Boolean).join(' '),
      page,
      ' ',
      description ? theme.style.description(description) : '',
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
