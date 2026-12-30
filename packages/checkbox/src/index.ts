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
  isNumberKey,
  ValidationError,
  Separator,
} from '@inquirer/core';
import type { Theme, Status, KeySpec, KeypressEvent } from '@inquirer/core';
import { useListPrompt } from '@inquirer/core/list';
import type { Choice as BaseChoice } from '@inquirer/core/list';
import { cursorHide } from '@inquirer/ansi';
import type { PartialDeep } from '@inquirer/type';
import { stripVTControlCharacters, styleText } from 'node:util';
import figures from '@inquirer/figures';

type CheckboxShortcutAction = 'all' | 'invert';

// A shortcut a user writes: the string form, or the object form core matches.
type ShortcutKey = KeySpec | string;

/** The shortcuts a user can rebind; `null` turns one off. */
type CheckboxShortcutOverrides = {
  all?: ShortcutKey | null;
  invert?: ShortcutKey | null;
};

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
  /**
   * The keys the `all` and `invert` shortcuts listen to; `null` turns one off.
   * `config.shortcuts` overrides them for a single call.
   */
  shortcuts: Record<CheckboxShortcutAction, ShortcutKey | null>;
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
  shortcuts: { all: 'a', invert: 'i' },
};

// The rebindable actions, with the word the help line shows next to each key
// (`@inquirer/i18n` translates those words by matching them).
const shortcutActions: ReadonlyArray<CheckboxShortcutAction> = ['all', 'invert'];

// The prompt's own keys, declared once: the match and the help line read the
// same specs. A shortcut landing on one of them is dropped — the built-in wins
// — so the help line never advertises a key that does nothing.
const ownKeys = {
  up: { name: 'up', ctrl: 'any' },
  down: { name: 'down', ctrl: 'any' },
  space: { name: 'space', ctrl: 'any' },
  enter: { name: 'enter', ctrl: 'any' },
} as const satisfies Record<string, KeySpec>;

// Every chord of the prompt's own keys: they match on their name alone, so a
// shortcut collides when it fires on any chord of the same key.
const ownKeyPresses: KeypressEvent[] = Object.values(ownKeys).flatMap(({ name }) => [
  { name, ctrl: false, shift: false },
  { name, ctrl: true, shift: false },
  { name, ctrl: false, shift: true },
  { name, ctrl: true, shift: true },
]);

function shadowsOwnKey(spec: ShortcutKey): boolean {
  return ownKeyPresses.some((press) => matchKeypress(press, spec));
}

// The key a printed cell names: `formatKey` printed the string a user writes,
// so the key is the cell's last token once its chord prefix is dropped, and a
// capital is readline's `{ name: 'a', shift: true }`. The matcher reads the same
// names and glyphs on both sides, so the token needs no table here.
function keyNameOf(cell: string): string {
  let name = cell;
  if (name.startsWith('ctrl+')) name = name.slice('ctrl+'.length);
  if (name.startsWith('shift+')) name = name.slice('shift+'.length);
  return /^[A-Z]$/.test(name) ? name.toLowerCase() : name;
}

// Two shortcuts collide when one keypress fires both: some chord of the first
// shortcut's key that the second matches too. Comparing the printed strings
// would miss `a` and `A` — a letter written without shift also matches the
// shifted one.
function collides(left: ShortcutKey, right: ShortcutKey): boolean {
  const name = keyNameOf(formatKey(left));
  return [false, true].some((ctrl) =>
    [false, true].some((shift) => {
      const press = { name, ctrl, shift };
      return matchKeypress(press, left) && matchKeypress(press, right);
    }),
  );
}

type ResolvedShortcuts = Partial<Record<CheckboxShortcutAction, ShortcutKey>>;

// Merge the theme slice (it carries the defaults) with `config.shortcuts`, the
// per-call value winning, then check the table: an unreachable chord is a
// config error, two actions whose keys collide are refused (the error names
// both), and a key the prompt's own keys shadow is dropped.
function resolveShortcuts(
  fromTheme: CheckboxTheme['shortcuts'],
  fromConfig: CheckboxShortcutOverrides | undefined,
): ResolvedShortcuts {
  const resolved: ResolvedShortcuts = {};
  const claimed: Array<{ action: CheckboxShortcutAction; input: ShortcutKey }> = [];

  for (const action of shortcutActions) {
    const configured = fromConfig?.[action];
    const input = configured === undefined ? fromTheme[action] : configured;
    if (input == null) continue;

    // Formatting parses the spec, which throws on a chord no terminal sends.
    const printed = formatKey(input);
    const other = claimed.find((entry) => collides(entry.input, input));
    if (other !== undefined) {
      const otherPrinted = formatKey(other.input);
      throw new ValidationError(
        printed === otherPrinted
          ? `[checkbox prompt] The "${other.action}" and "${action}" shortcuts are both "${printed}". Give each action its own key.`
          : `[checkbox prompt] The "${other.action}" and "${action}" shortcuts collide: "${otherPrinted}" and "${printed}" share a keypress. Give each action its own key.`,
      );
    }
    claimed.push({ action, input });

    if (shadowsOwnKey(input)) continue;
    resolved[action] = input;
  }

  return resolved;
}

// The vim `j`/`k` motions and emacs' `ctrl+p`/`ctrl+n` fire on every keystroke
// of those keys — the helpers behind them match the name alone, so any ctrl and
// shift combination arrives as the same motion. A shortcut that claims one of
// those keypresses turns that binding off for the whole prompt: the shortcut
// works, and the arrows (plus the other binding) still move. Exact through the
// matcher, so a shortcut the motion cannot claim leaves the binding alone.
const vimMotions: ReadonlyArray<KeypressEvent> = ['j', 'k'].flatMap((name) =>
  [false, true].flatMap((ctrl) =>
    [false, true].map((shift): KeypressEvent => ({ name, ctrl, shift })),
  ),
);

const emacsMotions: ReadonlyArray<KeypressEvent> = ['p', 'n'].flatMap((name) =>
  [false, true].map((shift): KeypressEvent => ({ name, ctrl: true, shift })),
);

function claimsMotion(spec: ShortcutKey, motions: ReadonlyArray<KeypressEvent>): boolean {
  return motions.some((motion) => matchKeypress(motion, spec));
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
  shortcuts?: CheckboxShortcutOverrides;
};

export default createPrompt(
  <const Value>(config: CheckboxConfig<Value>, done: (value: Array<Value>) => void) => {
    const { pageSize = 7, loop = true, required, validate = () => true } = config;
    const theme = useMemo(
      () => makeTheme<CheckboxTheme>(checkboxTheme, config.theme),
      [config.theme],
    );
    // `config.shortcuts` wins over `theme.shortcuts`; the resolved table drives
    // both the match and the help line.
    const shortcuts = useMemo(
      () => resolveShortcuts(theme.shortcuts, config.shortcuts),
      [theme.shortcuts, config.shortcuts],
    );
    // A shortcut on a vim (or emacs) motion turns that binding off for the
    // whole prompt, so the shortcut works and the arrows still move.
    const keybindings = useMemo(() => {
      const claimed = shortcutActions
        .map((action) => shortcuts[action])
        .filter((spec): spec is ShortcutKey => spec !== undefined);
      let bindings = theme.keybindings;
      if (claimed.some((spec) => claimsMotion(spec, vimMotions))) {
        bindings = bindings.filter((binding) => binding !== 'vim');
      }
      if (claimed.some((spec) => claimsMotion(spec, emacsMotions))) {
        bindings = bindings.filter((binding) => binding !== 'emacs');
      }
      return bindings;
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

      if (matchKeypress(key, ownKeys.enter)) {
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
      } else if (matchKeypress(key, ownKeys.space)) {
        if (!active.isSelectable()) {
          setError(theme.i18n.disabledError);
        } else {
          setError(undefined);
          toggle(active);
        }
      } else if (matchKeypress(key, shortcuts.all)) {
        const selectAll = choices.some(
          (choice) => choice.isSelectable() && !choice.checked,
        );
        setError(undefined);
        choices.forEach(check(selectAll));
      } else if (matchKeypress(key, shortcuts.invert)) {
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

    // The help line reads the same keys the prompt matches: the cells come from
    // `formatKey`, so a shortcut shows exactly the string a user would write.
    const keys: [string, string][] = [
      [`${formatKey(ownKeys.up)}${formatKey(ownKeys.down)}`, 'navigate'],
      [formatKey(ownKeys.space), 'select'],
    ];
    if (shortcuts.all) keys.push([formatKey(shortcuts.all), 'all']);
    if (shortcuts.invert) keys.push([formatKey(shortcuts.invert), 'invert']);
    keys.push([formatKey(ownKeys.enter), 'submit']);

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
