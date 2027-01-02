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
import type { Theme, Status } from '@inquirer/core';
import { useListPrompt } from '@inquirer/core/list';
import type { Choice as BaseChoice } from '@inquirer/core/list';
import { cursorHide } from '@inquirer/ansi';
import type { PartialDeep, PositiveInteger } from '@inquirer/type';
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
  i18n: {
    disabledError: string;
    requiredError: string;
    /** Shown when `validate` returns `false` instead of a message. */
    validationError: string;
  };
  /** The keys of the `all` and `invert` shortcuts; `null` turns one off. */
  shortcuts: Record<'all' | 'invert', ShortcutKey | string | null>;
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
  i18n: {
    disabledError: 'This option is disabled and cannot be selected.',
    requiredError: 'At least one choice must be selected',
    validationError: 'A valid selection must be made',
  },
  shortcuts: { all: { name: 'a' }, invert: { name: 'i' } },
};

// The prompt's own keys win over a shortcut on them, so the help line leaves
// such a shortcut out instead of advertising a key that never fires.
const ownKeyLabels: ReadonlySet<string> = new Set(
  ['up', 'down', 'space'].map((name) => formatKey({ name })),
);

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

type CheckboxConfig<Value = string, PageSize extends number = number> = {
  message: string;
  /** @deprecated Has no effect. Use `theme.prefix` instead. */
  prefix?: string;
  pageSize?: PositiveInteger<PageSize>;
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
  shortcuts?: Partial<CheckboxTheme['shortcuts']>;
};

export default createPrompt(
  <const Value, PageSize extends number = number>(
    config: CheckboxConfig<Value, PageSize>,
    done: (value: Array<Value>) => void,
  ) => {
    const { pageSize = 7, loop = true, required, validate = () => true } = config;
    const theme = useMemo(
      () =>
        makeTheme<CheckboxTheme>(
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
    const { keybindings } = theme;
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

    const submit = async () => {
      setStatus('loading');
      const selection = choices
        .map((choice) => choice.toData())
        .filter((choice) => choice.checked);
      const isValid =
        required && selection.length === 0
          ? theme.i18n.requiredError
          : await validate(selection);
      setStatus('idle');
      if (isValid === true) {
        setStatus('done');
        done(selection.map((choice) => choice.value));
      } else {
        setError(isValid || theme.i18n.validationError);
      }
    };

    // Space and the digit keys toggle a choice the same way: a disabled one
    // shows the error instead of being silently ignored, any other one gets
    // the cursor (already there for space) and flips.
    const toggleChoice = (item: (typeof choices)[number]) => {
      if (!item.isSelectable()) {
        setError(theme.i18n.disabledError);
        return;
      }
      setError(undefined);
      item.setActive();
      toggle(item);
    };

    useKeypress(async (key) => {
      // Checkbox handles keys directly rather than editing a line buffer: they
      // are kept from readline, so its line stays empty. All but Ctrl+D and
      // Escape on an idle prompt, which end the input; while validating, every
      // key is kept from readline, those two too.
      const endsInput = matchKeypress(key, 'ctrl+d') || matchKeypress(key, 'escape');
      if (status !== 'idle' || !endsInput) key.preventDefault();

      if (status !== 'idle') return;

      if (isEnterKey(key)) {
        await submit();
      } else if (isUpKey(key, keybindings) || isDownKey(key, keybindings)) {
        setError(undefined);
        if (isUpKey(key, keybindings)) {
          active.prev().setActive();
        } else {
          active.next().setActive();
        }
      } else if (isSpaceKey(key)) {
        toggleChoice(active);
      } else if (matchKeypress(key, theme.shortcuts.all)) {
        const selectAll = choices.some(
          (choice) => choice.isSelectable() && !choice.checked,
        );
        setError(undefined);
        choices.forEach(check(selectAll));
      } else if (matchKeypress(key, theme.shortcuts.invert)) {
        setError(undefined);
        choices.forEach(toggle);
      } else if (isNumberKey(key)) {
        const selectedItem = choices[Number(key.name) - 1];
        if (selectedItem) {
          toggleChoice(selectedItem);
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

    const keys: [string, string][] = [
      ['↑↓', 'navigate'],
      ['space', 'select'],
    ];
    for (const action of ['all', 'invert'] as const) {
      const spec = theme.shortcuts[action];
      if (spec == null) continue;
      const label = formatKey(spec);
      if (!ownKeyLabels.has(label)) keys.push([label, action]);
    }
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
