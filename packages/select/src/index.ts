import {
  createPrompt,
  useMemo,
  useReducer,
  useKeypress,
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
import { styleText } from 'node:util';
import figures from '@inquirer/figures';

// Only treat the typed line as a numeric index when it's plain digits from
// start to finish, so JS-numeric forms like `2e1` or `0x2` don't jump the
// cursor to a bogus index.
const numberLineRegex = /^\d+$/;

// The flow state of the prompt: `done` has no error field, so a settled
// prompt cannot keep (or render) a rejection, and it is terminal — no action
// changes it. Everything the list owns (active choice, page, search line)
// stays in `useListPrompt`.
type SelectState = { status: 'idle'; error: string | undefined } | { status: 'done' };

// Transitions rather than keys: `input` is every keypress that only moves the
// cursor or edits the search line, all of which dismiss a previous rejection.
type SelectAction =
  | { type: 'submit' }
  | { type: 'reject'; error: string }
  | { type: 'input' };

function selectReducer(state: SelectState, action: SelectAction): SelectState {
  if (state.status === 'done') return state;

  switch (action.type) {
    case 'submit':
      return { status: 'done' };
    case 'reject':
      return { status: 'idle', error: action.error };
    case 'input':
      // Returning the same state skips the render.
      return state.error === undefined ? state : { status: 'idle', error: undefined };
    default:
      return state;
  }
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
    const [state, dispatch] = useReducer<SelectState, SelectAction>(selectReducer, {
      status: 'idle',
      error: undefined,
    });
    const status: Status = state.status;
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

    useKeypress((key, rl) => {
      clearTimeout(searchTimeoutRef.current);

      if (isEnterKey(key)) {
        if (!active.isSelectable()) {
          dispatch({ type: 'reject', error: theme.i18n.disabledError });
        } else {
          dispatch({ type: 'submit' });
          done(active.value);
        }
        return;
      }

      dispatch({ type: 'input' });

      if (isUpKey(key, keybindings) || isDownKey(key, keybindings)) {
        rl.clearLine(0);
        if (isUpKey(key, keybindings)) {
          active.prev().setActive();
        } else {
          active.next().setActive();
        }
      } else if (isNumberKey(key) && numberLineRegex.test(rl.line)) {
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
        const searchTerm = rl.line.toLowerCase();
        const match = choices.find(
          (choice) =>
            choice.isSelectable() && choice.name.toLowerCase().startsWith(searchTerm),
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

    const helpLine = theme.style.keysHelpTip([
      ['↑↓', 'navigate'],
      ['⏎', 'select'],
    ]);

    if (state.status === 'done') {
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
      state.error ? theme.style.error(state.error) : '',
      helpLine,
    ]
      .filter(Boolean)
      .join('\n')
      .trimEnd();

    return `${lines}${cursorHide}`;
  },
);

export { Separator } from '@inquirer/core';
