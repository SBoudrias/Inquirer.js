import { stripVTControlCharacters, styleText } from 'node:util';
import figures from '@inquirer/figures';
import type { Prettify } from '@inquirer/type';
import type { Keybinding } from './key.ts';

/**
 * The named parts a prompt's main line is made of, passed to
 * `theme.style.statusLine()`.
 *
 * Each value is the already-styled rendering of one element of the line. A part
 * with no visible text — absent, an empty string, or an empty string the theme
 * styled into escape codes — is left out of the line. An `answer` part that is
 * present but carries no visible text still keeps the separator space before
 * it: that space is the slot the prompt's cursor sits in.
 */
export type StatusLineParts = {
  /**
   * The status prefix or spinner frame, as returned by `usePrefix()`. Set by
   * every prompt.
   */
  prefix?: string | undefined;

  /**
   * The styled question text, as returned by `style.message()`. Set by every
   * prompt.
   */
  message?: string | undefined;

  /**
   * The styled hint of the answer submitted when the user types nothing: the
   * `default` option (input, number), the y/n keyword hint (confirm), or the
   * collapsed key list (expand). Absent once the prompt is done.
   */
  defaultValue?: string | undefined;

  /**
   * What the user has at this moment: while the prompt is active, the input
   * being composed — the typed value (confirm, input, number, password), the
   * pressed key (expand, rawlist), or the search query (search); once the
   * prompt is done, the final answer as returned by `style.answer()` — the
   * selected choice (checkbox, expand, rawlist, select, search) or the typed
   * value (confirm, input, number, password).
   *
   * One part, one meaning: the user's current input, or their final answer —
   * whichever moment the prompt is at.
   */
  answer?: string | undefined;
};

/**
 * Union type representing the possible statuses of a prompt.
 *
 * -   `'loading'`: The prompt is currently loading.
 * -   `'idle'`: The prompt is loaded and currently waiting for the user to
 *     submit an answer.
 * -   `'done'`: The user has submitted an answer and the prompt is finished.
 * -   `string`: Any other string: The prompt is in a custom state.
 */
// `string & NonNullable<unknown>` accepts any string while keeping the three
// known statuses in autocompletion (`string` alone would absorb them).
export type Status = 'loading' | 'idle' | 'done' | (string & NonNullable<unknown>);

type DefaultTheme = {
  /**
   * Prefix to prepend to the message. If a function is provided, it will be
   * called with the current status of the prompt, and the return value will be
   * used as the prefix.
   *
   * @remarks
   * If `status === 'loading'`, this property is ignored and the spinner (styled
   * by the `spinner` property) will be displayed instead.
   *
   * @defaultValue
   * ```ts
   * // import { styleText } from 'node:util';
   * (status) => status === 'done' ? styleText('green', '✔') : styleText('blue', '?')
   * ```
   */
  prefix: string | Prettify<Omit<Record<Status, string>, 'loading'>>;

  /**
   * Configuration for the spinner that is displayed when the prompt is in the
   * `'loading'` state.
   *
   * We recommend the use of {@link https://github.com/sindresorhus/cli-spinners|cli-spinners} for a list of available spinners.
   */
  spinner: {
    /**
     * The time interval between frames, in milliseconds.
     *
     * @defaultValue
     * ```ts
     * 80
     * ```
     */
    interval: number;

    /**
     * A list of frames to show for the spinner.
     *
     * @defaultValue
     * ```ts
     * ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏']
     * ```
     */
    frames: string[];
  };

  /**
   * Alternative keybindings enabled for prompt navigation.
   *
   * @defaultValue
   * ```ts
   * process.env['INQUIRER_KEYBINDINGS']
   * ```
   */
  keybindings: ReadonlyArray<Keybinding>;

  /**
   * Object containing functions to style different parts of the prompt.
   */
  style: {
    /**
     * Style to apply to the user's answer once it has been submitted.
     *
     * @param text - The user's answer.
     * @returns The styled answer.
     *
     * @defaultValue
     * ```ts
     * // import { styleText } from 'node:util';
     * (text) => styleText('cyan', text)
     * ```
     */
    answer: (text: string) => string;

    /**
     * Style to apply to the message displayed to the user.
     *
     * @param text - The message to style.
     * @param status - The current status of the prompt.
     * @returns The styled message.
     *
     * @defaultValue
     * ```ts
     * // import { styleText } from 'node:util';
     * (text, status) => styleText('bold', text)
     * ```
     */
    message: (text: string, status: Status) => string;

    /**
     * Style to apply to error messages.
     *
     * @param text - The error message.
     * @returns The styled error message.
     *
     * @defaultValue
     * ```ts
     * // import { styleText } from 'node:util';
     * (text) => styleText('red', `> ${text}`)
     * ```
     */
    error: (text: string) => string;

    /**
     * Style to apply to the default answer when one is provided.
     *
     * @param text - The default answer.
     * @returns The styled default answer.
     *
     * @defaultValue
     * ```ts
     * // import { styleText } from 'node:util';
     * (text) => styleText('dim', `(${text})`)
     * ```
     */
    defaultAnswer: (text: string) => string;

    /**
     * Style to apply to help text.
     *
     * @param text - The help text.
     * @returns The styled help text.
     *
     * @defaultValue
     * ```ts
     * // import { styleText } from 'node:util';
     * (text) => styleText('dim', text)
     * ```
     */
    help: (text: string) => string;

    /**
     * Style to apply to highlighted text.
     *
     * @param text - The text to highlight.
     * @returns The highlighted text.
     *
     * @defaultValue
     * ```ts
     * // import { styleText } from 'node:util';
     * (text) => styleText('cyan', text)
     * ```
     */
    highlight: (text: string) => string;

    /**
     * Style to apply to keyboard keys referred to in help texts.
     *
     * @param text - The key to style.
     * @returns The styled key.
     *
     * @defaultValue
     * ```ts
     * // import { styleText } from 'node:util';
     * (text) => styleText('cyan', styleText('bold', `<${text}>`))
     * ```
     */
    key: (text: string) => string;

    /**
     * Renders a prompt's main line from its named parts.
     *
     * Each part is the already-styled rendering of one element of the line:
     * absent parts, and parts with no visible text, are omitted, so a part a
     * prompt doesn't render — or styles around an empty string, as
     * `style.answer('')` does — leaves no separator behind. An `answer` part
     * that is present but carries no visible text keeps the separator space
     * before it: it is the slot the cursor sits in until the answer has text.
     *
     * @param parts - The parts of the main line, keyed by name.
     * @returns The rendered main line.
     *
     * @defaultValue
     * ```ts
     * // import { stripVTControlCharacters } from 'node:util';
     * (parts) => {
     *   const line = [parts.prefix, parts.message, parts.defaultValue, parts.answer]
     *     .filter(
     *       (part): part is string =>
     *         typeof part === 'string' && stripVTControlCharacters(part).length > 0,
     *     )
     *     .join(' ');
     *   const emptyAnswer =
     *     parts.answer !== undefined &&
     *     stripVTControlCharacters(parts.answer).length === 0;
     *   return emptyAnswer && line !== '' ? `${line} ` : line;
     * }
     * ```
     */
    statusLine: (parts: StatusLineParts) => string;

    /**
     * Renders the key-hints line (e.g. `"↑↓ navigate • ⏎ select"`): a bold
     * key followed by a dim label, joined with a dim separator.
     *
     * @param keys - The key/label pairs shown, in display order.
     * @returns The rendered line, or nothing to omit it.
     *
     * @defaultValue
     * ```ts
     * // import { styleText } from 'node:util';
     * (keys) => keys
     *   .map(([key, action]) => `${styleText('bold', key)} ${styleText('dim', action)}`)
     *   .join(styleText('dim', ' • '))
     * ```
     */
    keysHelpTip: (keys: Array<[key: string, action: string]>) => string | undefined;
  };
};

export type Theme<Extension extends object = object> = Extension & DefaultTheme;

export const defaultTheme: DefaultTheme = {
  prefix: {
    idle: styleText('blue', '?'),
    done: styleText('green', figures.tick),
  },
  spinner: {
    interval: 80,
    frames: ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏'].map((frame) =>
      styleText('yellow', frame),
    ),
  },
  keybindings: [],
  style: {
    answer: (text: string) => styleText('cyan', text),
    message: (text: string) => styleText('bold', text),
    error: (text) => styleText('red', `> ${text}`),
    defaultAnswer: (text) => styleText('dim', `(${text})`),
    help: (text: string) => styleText('dim', text),
    highlight: (text: string) => styleText('cyan', text),
    key: (text: string) => styleText('cyan', styleText('bold', `<${text}>`)),
    statusLine: (parts: StatusLineParts) => {
      const line = [parts.prefix, parts.message, parts.defaultValue, parts.answer]
        .filter(
          (part): part is string =>
            typeof part === 'string' && stripVTControlCharacters(part).length > 0,
        )
        .join(' ');
      const emptyAnswer =
        parts.answer !== undefined && stripVTControlCharacters(parts.answer).length === 0;
      // An empty answer leaves the separator space before it: the slot the
      // cursor sits in. Its own bytes stay out of the line.
      return emptyAnswer && line !== '' ? `${line} ` : line;
    },
    keysHelpTip: (keys: Array<[key: string, action: string]>) =>
      keys
        .map(([key, action]) => `${styleText('bold', key)} ${styleText('dim', action)}`)
        .join(styleText('dim', ' • ')),
  },
};
