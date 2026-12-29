import {
  createPrompt,
  useMemo,
  useState,
  useKeypress,
  useVimNavigation,
  usePrefix,
  useRef,
  useEffect,
  isBackspaceKey,
  isEnterKey,
  isUpKey,
  isDownKey,
  isNumberKey,
  Separator,
  ValidationError,
  makeTheme,
} from '@inquirer/core';
import type { Theme, Status } from '@inquirer/core';
import { useListPrompt } from '@inquirer/core/list';
import type { Choice } from '@inquirer/core/list';
import { cursorHide } from '@inquirer/ansi';
import type { PartialDeep } from '@inquirer/type';
import { stripVTControlCharacters, styleText } from 'node:util';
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

type SelectConfig<Value> = {
  message: string;
  choices: ReadonlyArray<Value | Choice<Value> | Separator>;
  pageSize?: number;
  loop?: boolean;
  default?: NoInfer<Value>;
  theme?: PartialDeep<Theme<SelectTheme>>;
};

export default createPrompt(
  <const Value>(config: SelectConfig<Value>, done: (value: Value) => void) => {
    const { loop = true, pageSize = 7 } = config;
    const theme = useMemo(
      () => makeTheme<SelectTheme>(selectTheme, config.theme),
      [config.theme],
    );
    const { keybindings } = theme;
    const [status, setStatus] = useState<Status>('idle');
    const prefix = usePrefix({ status, theme });
    const searchTimeoutRef = useRef<ReturnType<typeof setTimeout>>();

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
          const target =
            vimMotion.type === 'first'
              ? choices.find((choice) => choice.isSelectable())
              : choices.findLast((choice) => choice.isSelectable());
          target?.setActive();
        }
        return;
      }

      if (isEnterKey(key)) {
        if (!active.isSelectable()) {
          setError(theme.i18n.disabledError);
        } else {
          setStatus('done');
          done(active.value);
        }
      } else if (isUpKey(key, keybindings) || isDownKey(key, keybindings)) {
        rl.clearLine(0);
        if (isUpKey(key, keybindings)) {
          active.prev().setActive();
        } else {
          active.next().setActive();
        }
      } else if (
        isNumberKey(key) &&
        numberLineRegex.test(rl.line) &&
        // Only a 1-based index selects a choice: past the last index (e.g.
        // "2025" in a list of years) or below the first ("0"), search the
        // names instead.
        Number(rl.line) >= 1 &&
        Number(rl.line) <= choices.length
      ) {
        const item = choices[Number(rl.line) - 1];
        if (item?.isSelectable()) {
          item.setActive();
        }

        searchTimeoutRef.current = setTimeout(() => {
          rl.clearLine(0);
        }, 700);
      } else if (isBackspaceKey(key)) {
        rl.clearLine(0);
      } else if (searchEnabled && rl.line !== '') {
        // An empty line matches every choice, so keys that type nothing
        // (left/right, home/end, page up/down, escape) must not search.
        // Normalize both sides so a decomposed accent typed at the terminal
        // still matches the composed form in a choice name (and vice versa).
        const searchTerm = rl.line.toLowerCase().normalize();
        const match = choices.find(
          (choice) =>
            choice.isSelectable() &&
            stripVTControlCharacters(choice.name)
              .toLowerCase()
              .normalize()
              .startsWith(searchTerm),
        );

        match?.setActive();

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
