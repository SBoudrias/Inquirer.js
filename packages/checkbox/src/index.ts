import {
  createPrompt,
  useMemo,
  useState,
  useKeypress,
  usePrefix,
  makeTheme,
  formatKey,
  matchKeypress,
  isUpKey,
  isDownKey,
  isSpaceKey,
  isNumberKey,
  isEnterKey,
  ValidationError,
  Separator,
} from '@inquirer/core';
import type { Theme, Status, KeypressEvent, Keybinding } from '@inquirer/core';
import { useListPrompt } from '@inquirer/core/list';
import type { Choice as BaseChoice } from '@inquirer/core/list';
import { cursorHide } from '@inquirer/ansi';
import type { PartialDeep } from '@inquirer/type';
import { stripVTControlCharacters, styleText } from 'node:util';
import figures from '@inquirer/figures';

type ShortcutKey = { name: string; ctrl?: boolean; shift?: boolean };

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
  /** The keys of the `all` and `invert` shortcuts; `null` turns one off. */
  shortcuts: Record<'all' | 'invert', ShortcutKey | null>;
};

// The deprecated `config.shortcuts` also takes a key as a string (`'ctrl+a'`),
// which `makeTheme` and `matchKeypress` read too.
type LegacyShortcuts = Record<'all' | 'invert', ShortcutKey | string | null>;
type CheckboxShortcutTheme = Omit<CheckboxTheme, 'shortcuts'> & {
  shortcuts: LegacyShortcuts;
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
  shortcuts: { all: { name: 'a' }, invert: { name: 'i' } },
};

// The prompt's own keys win over a shortcut on them, so the help line leaves
// such a shortcut out instead of advertising a key that never fires.
const ownKeyLabels: ReadonlySet<string> = new Set(
  ['up', 'down', 'space'].map((name) => formatKey({ name })),
);

// The keypresses each navigation binding reads. A shortcut on one of them
// turns that binding off for the prompt, so the shortcut fires and the arrows
// still move.
const motions: Record<Keybinding, ReadonlyArray<KeypressEvent>> = {
  vim: [
    { name: 'j', ctrl: false, shift: false },
    { name: 'k', ctrl: false, shift: false },
  ],
  emacs: [
    { name: 'n', ctrl: true, shift: false },
    { name: 'p', ctrl: true, shift: false },
  ],
};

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
  /**
   * @deprecated Use `theme.shortcuts` instead. Kept for existing callers: a
   * value given here still wins over the theme's key for that call.
   */
  shortcuts?: Partial<LegacyShortcuts>;
};

export default createPrompt(
  <const Value>(config: CheckboxConfig<Value>, done: (value: Array<Value>) => void) => {
    const { pageSize = 7, loop = true, required, validate = () => true } = config;
    const theme = useMemo(
      () =>
        makeTheme<CheckboxShortcutTheme>(
          checkboxTheme,
          config.theme,
          // Merged as the last theme slice, so it wins and `makeTheme` checks it.
          // oxlint-disable-next-line typescript/no-deprecated -- the prompt honors the legacy shortcuts option
          config.shortcuts === undefined ? undefined : { shortcuts: config.shortcuts },
        ),
      [
        config.theme,
        // oxlint-disable-next-line typescript/no-deprecated -- the legacy shortcuts option is a memo dependency
        config.shortcuts,
      ],
    );
    // Each live shortcut with the label its help line prints.
    const shortcuts = useMemo(() => {
      const live: Partial<
        Record<'all' | 'invert', { spec: string | ShortcutKey; label: string }>
      > = {};
      for (const action of ['all', 'invert'] as const) {
        const spec = theme.shortcuts[action];
        if (spec == null) continue;
        const label = formatKey(spec);
        if (!ownKeyLabels.has(label)) live[action] = { spec, label };
      }
      return live;
    }, [theme.shortcuts]);
    const keybindings = useMemo(() => {
      const specs = [shortcuts.all?.spec, shortcuts.invert?.spec];
      return theme.keybindings.filter(
        (binding) =>
          !motions[binding].some((motion) =>
            specs.some((spec) => matchKeypress(motion, spec)),
          ),
      );
    }, [shortcuts, theme.keybindings]);
    const [status, setStatus] = useState<Status>('idle');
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

    const [errorMsg, setError] = useState<string>();

    useKeypress(async (key, rl) => {
      // Checkbox handles keys directly rather than editing a line buffer;
      // clearing readline's line prevents spaces and shortcut keys from
      // accumulating in rl.line and Node readline's _undoStack.
      if (rl.line.length > 0) {
        rl.clearLine(0);
      }

      if (status !== 'idle') return;

      if (isEnterKey(key)) {
        setStatus('loading');
        const selection = choices
          .map((choice) => choice.toData())
          .filter((choice) => choice.checked);
        const isValid =
          required && selection.length === 0
            ? 'At least one choice must be selected'
            : await validate(selection);
        setStatus('idle');
        if (isValid === true) {
          setStatus('done');
          done(selection.map((choice) => choice.value));
        } else {
          setError(isValid || 'You must select a valid value');
        }
      } else if (isUpKey(key, keybindings) || isDownKey(key, keybindings)) {
        if (errorMsg) {
          setError(undefined);
        }
        if (isUpKey(key, keybindings)) {
          active.prev().setActive();
        } else {
          active.next().setActive();
        }
      } else if (isSpaceKey(key)) {
        if (!active.isSelectable()) {
          setError(theme.i18n.disabledError);
        } else {
          setError(undefined);
          toggle(active);
        }
      } else if (matchKeypress(key, shortcuts.all?.spec)) {
        const selectAll = choices.some(
          (choice) => choice.isSelectable() && !choice.checked,
        );
        setError(undefined);
        choices.forEach(check(selectAll));
      } else if (matchKeypress(key, shortcuts.invert?.spec)) {
        setError(undefined);
        choices.forEach(toggle);
      } else if (isNumberKey(key)) {
        const selectedItem = choices[Number(key.name) - 1];
        if (selectedItem) {
          if (!selectedItem.isSelectable()) {
            // The digit landed on a disabled choice; show the same error the
            // space key shows instead of silently ignoring the keypress.
            setError(theme.i18n.disabledError);
          } else {
            setError(undefined);
            selectedItem.setActive();
            toggle(selectedItem);
          }
        }
      }
    });

    const message = theme.style.message(config.message, status);

    if (status === 'done') {
      const allChoices = choices.map((choice) => choice.toData());
      const selection = allChoices.filter((choice) => choice.checked);
      const answer = theme.style.answer(
        theme.style.renderSelectedChoices(selection, allChoices),
      );

      return theme.style.statusLine({
        prefix,
        message,
        // No selected choice means nothing to show once settled: pass no
        // part, so no cursor slot trails the line.
        answer: stripVTControlCharacters(answer) === '' ? undefined : answer,
      });
    }

    // The help line reads the same keys the prompt matches: a shortcut shows
    // the string the user would write for it.
    const keys: [string, string][] = [
      ['↑↓', 'navigate'],
      ['space', 'select'],
    ];
    if (shortcuts.all) keys.push([shortcuts.all.label, 'all']);
    if (shortcuts.invert) keys.push([shortcuts.invert.label, 'invert']);
    keys.push(['⏎', 'submit']);

    const helpLine = theme.style.keysHelpTip(keys);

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
