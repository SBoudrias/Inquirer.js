import {
  createPrompt,
  useMemo,
  useReducer,
  useKeypress,
  usePrefix,
  makeTheme,
  isUpKey,
  isDownKey,
  isSpaceKey,
  isNumberKey,
  isEnterKey,
  ValidationError,
  Separator,
} from '@inquirer/core';
import type { Theme, Status } from '@inquirer/core';
import { useListPrompt } from '@inquirer/core/list';
import type { Choice as BaseChoice } from '@inquirer/core/list';
import { cursorHide } from '@inquirer/ansi';
import type { PartialDeep } from '@inquirer/type';
import { styleText } from 'node:util';
import figures from '@inquirer/figures';

type CheckboxTheme = {
  icon: {
    checked: string;
    unchecked: string;
    cursor: string;
    disabledChecked: string;
    disabledUnchecked: string;
  };
  style: {
    disabled: (text: string) => string;
    renderSelectedChoices: <T>(
      selectedChoices: ReadonlyArray<NormalizedChoice<T>>,
      allChoices: ReadonlyArray<NormalizedChoice<T>>,
    ) => string;
    description: (text: string) => string;
  };
  i18n: { disabledError: string };
};

type CheckboxShortcuts = {
  all?: string | null;
  invert?: string | null;
};

const checkboxTheme: CheckboxTheme = {
  icon: {
    checked: styleText('green', figures.circleFilled),
    unchecked: figures.circle,
    cursor: figures.pointer,
    disabledChecked: styleText('green', figures.circleDouble),
    disabledUnchecked: '-',
  },
  style: {
    disabled: (text: string) => styleText('dim', text),
    renderSelectedChoices: (selectedChoices) =>
      selectedChoices.map((choice) => choice.short).join(', '),
    description: (text: string) => styleText('cyan', text),
  },
  i18n: { disabledError: 'This option is disabled and cannot be toggled.' },
};

// Flow state of the prompt: only `idle` carries an error, so a prompt whose
// answer was accepted holds no error at all, and `done` is terminal. The
// checked set and cursor stay in `useListPrompt`.
type CheckboxState =
  | { status: 'idle'; error: string | undefined }
  | { status: 'loading' }
  | { status: 'done' };

// Transitions rather than keys: `input` is every keypress that only moves the
// cursor or changes the selection, all of which dismiss a previous rejection;
// `reject` covers both a disabled choice and a failed `validate()`.
type CheckboxAction =
  | { type: 'submit' }
  | { type: 'accept' }
  | { type: 'reject'; error: string }
  | { type: 'input' };

function checkboxReducer(state: CheckboxState, action: CheckboxAction): CheckboxState {
  if (state.status === 'done') return state;

  switch (action.type) {
    case 'submit':
      return state.status === 'idle' ? { status: 'loading' } : state;
    case 'accept':
      return state.status === 'loading' ? { status: 'done' } : state;
    case 'reject':
      return { status: 'idle', error: action.error };
    case 'input':
      // Returning the same state skips the render.
      return state.status === 'idle' && state.error !== undefined
        ? { status: 'idle', error: undefined }
        : state;
    default:
      return state;
  }
}

type Choice<Value> = BaseChoice<Value> & {
  checkedName?: string;
  checked?: boolean;
};

type NormalizedChoice<Value> = {
  value: Value;
  name: string;
  description?: string;
  short: string;
  disabled: boolean | string;
  checkedName: string;
  checked: boolean;
};

type CheckboxConfig<Value = string> = {
  message: string;
  /** @deprecated Has no effect. Use `theme.prefix` instead. */
  prefix?: string;
  pageSize?: number;
  choices: ReadonlyArray<Value | Choice<Value> | Separator>;
  loop?: boolean;
  required?: boolean;
  validate?: (
    choices: readonly NormalizedChoice<Value>[],
  ) => boolean | string | Promise<string | boolean>;
  theme?: PartialDeep<Theme<CheckboxTheme>>;
  shortcuts?: CheckboxShortcuts;
};

export default createPrompt(
  <const Value>(config: CheckboxConfig<Value>, done: (value: Array<Value>) => void) => {
    const { pageSize = 7, loop = true, required, validate = () => true } = config;
    const shortcuts = { all: 'a', invert: 'i', ...config.shortcuts };
    const theme = useMemo(
      () => makeTheme<CheckboxTheme>(checkboxTheme, config.theme),
      [config.theme],
    );
    const { keybindings } = theme;
    const [state, dispatch] = useReducer<CheckboxState, CheckboxAction>(checkboxReducer, {
      status: 'idle',
      error: undefined,
    });
    const status: Status = state.status;
    const prefix = usePrefix({ status, theme });
    const { choices, active, page } = useListPrompt({
      choices: config.choices,
      pageSize,
      loop,
      extend: (choice, raw: Choice<Value> | undefined) => ({
        checkedName: raw?.checkedName ?? choice.name,
        checked: raw?.checked ?? false,
      }),
      renderItem({ item, isActive }) {
        if (Separator.isSeparator(item)) {
          return ` ${item.separator}`;
        }

        const cursor = isActive ? theme.icon.cursor : ' ';

        if (item.disabled) {
          const disabledLabel =
            typeof item.disabled === 'string' ? item.disabled : '(disabled)';
          const checkbox = item.checked
            ? theme.icon.disabledChecked
            : theme.icon.disabledUnchecked;
          return theme.style.disabled(
            `${cursor}${checkbox} ${item.name} ${disabledLabel}`,
          );
        }

        const checkbox = item.checked ? theme.icon.checked : theme.icon.unchecked;
        const name = item.checked ? item.checkedName : item.name;
        const color = isActive ? theme.style.highlight : (x: string) => x;
        return color(`${cursor}${checkbox} ${name}`);
      },
    });

    const toggle = (item: (typeof choices)[number]) => {
      if (item.isSelectable()) {
        item.update({ checked: !item.checked });
      }
    };

    const check = (checked: boolean) => (item: (typeof choices)[number]) => {
      if (item.isSelectable()) {
        item.update({ checked });
      }
    };

    if (!active) {
      throw new ValidationError(
        '[checkbox prompt] No selectable choices. All choices are disabled.',
      );
    }

    useKeypress(async (key, rl) => {
      // Checkbox handles keys directly rather than editing a line buffer;
      // clearing readline's line prevents spaces and shortcut keys from
      // accumulating in rl.line and Node readline's _undoStack.
      if (rl.line.length > 0) {
        rl.clearLine(0);
      }

      if (state.status !== 'idle') return;

      if (isEnterKey(key)) {
        dispatch({ type: 'submit' });
        const selection = choices
          .map((choice) => choice.toData())
          .filter((choice) => choice.checked);
        const isValid = await validate(selection);
        if (required && selection.length === 0) {
          dispatch({ type: 'reject', error: 'At least one choice must be selected' });
        } else if (isValid === true) {
          dispatch({ type: 'accept' });
          done(selection.map((choice) => choice.value));
        } else {
          dispatch({ type: 'reject', error: isValid || 'You must select a valid value' });
        }
      } else if (isUpKey(key, keybindings) || isDownKey(key, keybindings)) {
        dispatch({ type: 'input' });
        if (isUpKey(key, keybindings)) {
          active.prev().setActive();
        } else {
          active.next().setActive();
        }
      } else if (isSpaceKey(key)) {
        if (!active.isSelectable()) {
          dispatch({ type: 'reject', error: theme.i18n.disabledError });
        } else {
          dispatch({ type: 'input' });
          toggle(active);
        }
      } else if (key.name === shortcuts.all) {
        const selectAll = choices.some(
          (choice) => choice.isSelectable() && !choice.checked,
        );
        dispatch({ type: 'input' });
        choices.forEach(check(selectAll));
      } else if (key.name === shortcuts.invert) {
        dispatch({ type: 'input' });
        choices.forEach(toggle);
      } else if (isNumberKey(key)) {
        const selectedItem = choices[Number(key.name) - 1];
        if (selectedItem) {
          if (!selectedItem.isSelectable()) {
            // The digit landed on a disabled choice; show the same error the
            // space key shows instead of silently ignoring the keypress.
            dispatch({ type: 'reject', error: theme.i18n.disabledError });
          } else {
            dispatch({ type: 'input' });
            selectedItem.setActive();
            toggle(selectedItem);
          }
        }
      }
    });

    const message = theme.style.message(config.message, status);

    if (state.status === 'done') {
      const allChoices = choices.map((choice) => choice.toData());
      const selection = allChoices.filter((choice) => choice.checked);
      const answer = theme.style.answer(
        theme.style.renderSelectedChoices(selection, allChoices),
      );

      return theme.style.statusLine({ prefix, message, answer });
    }

    const keys: [string, string][] = [
      ['↑↓', 'navigate'],
      ['space', 'select'],
    ];
    if (shortcuts.all) keys.push([shortcuts.all, 'all']);
    if (shortcuts.invert) keys.push([shortcuts.invert, 'invert']);
    keys.push(['⏎', 'submit']);

    const helpLine = theme.style.keysHelpTip(keys);

    const lines = [
      theme.style.statusLine({ prefix, message }),
      page,
      ' ',
      active.description ? theme.style.description(active.description) : '',
      state.status === 'idle' && state.error ? theme.style.error(state.error) : '',
      helpLine,
    ]
      .filter(Boolean)
      .join('\n')
      .trimEnd();

    return `${lines}${cursorHide}`;
  },
);

export { Separator } from '@inquirer/core';
