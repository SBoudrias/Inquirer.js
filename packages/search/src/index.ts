import {
  createPrompt,
  useMemo,
  useState,
  useKeypress,
  usePrefix,
  useEffect,
  useRef,
  useAsyncSource,
  formatKey,
  matchKeypress,
  Separator,
  makeTheme,
} from '@inquirer/core';
import type { Theme, Status, KeySpec } from '@inquirer/core';
import { useListPrompt } from '@inquirer/core/list';
import type { Choice } from '@inquirer/core/list';
import { stripVTControlCharacters, styleText } from 'node:util';
import figures from '@inquirer/figures';
import type { PartialDeep } from '@inquirer/type';

type SearchTheme = {
  icon: { cursor: string };
  style: {
    disabled: (text: string) => string;
    searchTerm: (text: string) => string;
    description: (text: string) => string;
  };
};

const searchTheme: SearchTheme = {
  icon: { cursor: figures.pointer },
  style: {
    disabled: (text: string) => styleText('dim', `- ${text}`),
    searchTerm: (text: string) => styleText('cyan', text),
    description: (text: string) => styleText('cyan', text),
  },
};

// The prompt's own keys, declared once: the match and the help line read the
// same specs, so the hint cannot promise a key the prompt ignores.
const ownKeys = {
  up: { name: 'up', ctrl: 'any' },
  down: { name: 'down', ctrl: 'any' },
  enter: { name: 'enter', ctrl: 'any' },
  tab: { name: 'tab', ctrl: 'any' },
} as const satisfies Record<string, KeySpec>;

type SearchConfig<Value = string> = {
  message: string;
  source: (
    term: string | undefined,
    opt: { signal: AbortSignal },
  ) =>
    | ReadonlyArray<Value | Choice<Value> | Separator>
    | Promise<ReadonlyArray<Value | Choice<Value> | Separator>>;
  validate?: (value: Value) => boolean | string | Promise<string | boolean>;
  pageSize?: number;
  loop?: boolean;
  default?: NoInfer<Value>;
  initialValue?: string;
  theme?: PartialDeep<Theme<SearchTheme>>;
};

type SearchResults<Value> = ReadonlyArray<Value | Choice<Value> | Separator>;

// Flow state of the prompt: the query the source searches on, and the
// submission of the active choice — idle, validating a `validate()` run, or
// done. Only the idle state carries an error, so a validating or done prompt
// cannot hold a rejected choice's error; the source subscription
// (`useAsyncSource`) and the list (`useListPrompt`) keep their own state.
type SearchState =
  | { status: 'idle'; term: string; error: string | undefined }
  | { status: 'validating'; term: string }
  | { status: 'done'; term: string };

// Transitions rather than keys: `input` is a new query, which also dismisses
// the previous query's rejection or validation; `navigate` moves the cursor
// to another choice and dismisses the rejected choice's error.
type SearchAction =
  | { type: 'input'; term: string }
  | { type: 'navigate' }
  | { type: 'submit' }
  | { type: 'accept' }
  | { type: 'reject'; error: string };

function searchReducer(state: SearchState, action: SearchAction): SearchState {
  if (state.status === 'done') return state;

  switch (action.type) {
    case 'input':
      // Returning the same state skips the render.
      return state.status === 'idle' &&
        state.term === action.term &&
        state.error === undefined
        ? state
        : { status: 'idle', term: action.term, error: undefined };
    case 'navigate':
      return state.status === 'idle' && state.error !== undefined
        ? { status: 'idle', term: state.term, error: undefined }
        : state;
    case 'submit':
      return state.status === 'idle' ? { status: 'validating', term: state.term } : state;
    case 'accept':
      return state.status === 'validating' ? { status: 'done', term: state.term } : state;
    case 'reject':
      return state.status === 'validating'
        ? { status: 'idle', term: state.term, error: action.error }
        : state;
    default:
      return state;
  }
}

// Shared only while no batch has settled yet (mount, or an errored source):
// settled batches are always fresh arrays, so `useListPrompt` treats each
// one as a new batch (resetting the cursor and re-running `initialActive`).
const EMPTY_RESULTS: ReadonlyArray<never> = [];

export default createPrompt(
  <const Value>(config: SearchConfig<Value>, done: (value: Value) => void) => {
    const { loop = true, pageSize = 7, validate = () => true } = config;
    const theme = useMemo(
      () => makeTheme<SearchTheme>(searchTheme, config.theme),
      [config.theme],
    );
    const [state, setState] = useState<SearchState>({
      status: 'idle',
      term: config.initialValue ?? '',
      error: undefined,
    });
    const dispatch = (action: SearchAction) => {
      setState((prev) => searchReducer(prev, action));
    };
    const searchTerm = state.term;

    const source = useAsyncSource<SearchResults<Value>>(
      (opt) => config.source(searchTerm || undefined, opt),
      [searchTerm],
    );

    // A fresh array per settled batch: a new batch reference always
    // reaches `useListPrompt` (which skips its proxy rebuild when the
    // elements are equal but still resets the active cursor), and the
    // snapshot keeps mutations to an array reused by `source` detectable.
    const batch = useMemo<SearchResults<Value>>(
      () => (source.value === undefined ? EMPTY_RESULTS : source.value.slice()),
      [source.version],
    );

    const defaultApplied = useRef(false);

    const status: Status =
      state.status === 'idle' && source.status === 'pending' ? 'loading' : state.status;

    const prefix = usePrefix({
      status: status === 'validating' ? 'loading' : status,
      theme,
    });

    const { active, page } = useListPrompt({
      choices: batch,
      pageSize,
      loop,
      initialActive: (list) => {
        const shouldPreselect =
          source.value !== undefined && !defaultApplied.current && 'default' in config;
        if (shouldPreselect) {
          defaultApplied.current = true;
        }
        return shouldPreselect
          ? list.find((item) => item.value === config.default && !item.disabled)
          : undefined;
      },
      renderItem({ item, isActive }) {
        if (Separator.isSeparator(item)) {
          return ` ${item.separator}`;
        }

        if (item.disabled) {
          const disabledLabel =
            typeof item.disabled === 'string' ? item.disabled : '(disabled)';
          return theme.style.disabled(`${item.name} ${disabledLabel}`);
        }

        return isActive
          ? theme.style.highlight(`${theme.icon.cursor} ${item.name}`)
          : `  ${item.name}`;
      },
    });

    useEffect((rl) => {
      if (config.initialValue) {
        rl.write(config.initialValue);
      }
    }, []);

    useKeypress(async (key, rl) => {
      // Rewrite readline's line when a key landed in it that does not belong to the
      // term: the tab character, or any key pressed while validating.
      const replaceLine = (next: string) => {
        rl.clearLine(0);
        rl.write(next);
      };

      // A choice name can carry terminal styling, which belongs to the display
      // only: the term compared with the active choice, written to readline and
      // handed to `source` is the plain text of the name.
      //
      // The screen renderer composes what it paints, so a name typed with a
      // decomposed accent is the same text as the composed choice name it
      // shows. Compare the two in one form; the text itself stays untouched.
      const isSameTerm = (name: string, term: string) =>
        name.normalize() === term.normalize();

      if (state.status === 'validating') {
        replaceLine(searchTerm);
        return;
      }
      if (status === 'loading' && matchKeypress(key, ownKeys.tab)) {
        // Undo just the tab readline inserted, keeping the cursor in place.
        // Shift+Tab (and other tab variants) insert nothing to undo.
        if (rl.line !== searchTerm) {
          rl.write('', { name: 'backspace' });
        }
        return;
      }
      if (matchKeypress(key, ownKeys.enter)) {
        if (active && status === 'idle') {
          dispatch({ type: 'submit' });
          const isValid = await validate(active.value);

          if (isValid === true) {
            dispatch({ type: 'accept' });
            done(active.value);
          } else if (isSameTerm(stripVTControlCharacters(active.name), searchTerm)) {
            // The line event cleared readline's line, unless keys pressed while
            // validating restored it; clear first so restoring the rejected term
            // does not duplicate it.
            rl.clearLine(0);
            rl.write(searchTerm);
            dispatch({
              type: 'reject',
              error: isValid || 'You must provide a valid value',
            });
          } else {
            // Reset line with new search term
            const name = stripVTControlCharacters(active.name);
            rl.clearLine(0);
            rl.write(name);
            dispatch({ type: 'input', term: name });
          }
        } else {
          // Reset the readline line value to the previous value. On line event, the value
          // get cleared, forcing the user to re-enter the value instead of fixing it.
          rl.write(searchTerm);
        }
      } else if (matchKeypress(key, ownKeys.tab)) {
        const completion = active && stripVTControlCharacters(active.name);
        if (completion === undefined || isSameTerm(completion, searchTerm)) {
          // Nothing to complete: undo just the tab readline inserted, keeping
          // the cursor in place. Shift+Tab (and other tab variants) insert
          // nothing to undo.
          if (rl.line !== searchTerm) {
            rl.write('', { name: 'backspace' });
          }
        } else {
          replaceLine(completion);
          dispatch({ type: 'input', term: completion });
        }
      } else if (matchKeypress(key, ownKeys.up) || matchKeypress(key, ownKeys.down)) {
        if (rl.line !== searchTerm) {
          replaceLine(searchTerm);
        }
        if (status !== 'loading') {
          const target = matchKeypress(key, ownKeys.up) ? active?.prev() : active?.next();
          if (target && target !== active) {
            target.setActive();
            dispatch({ type: 'navigate' });
          }
        }
      } else {
        dispatch({ type: 'input', term: rl.line });
      }
    });

    const message = theme.style.message(
      config.message,
      status === 'validating' ? 'loading' : status,
    );

    const helpLine = theme.style.keysHelpTip([
      [`${formatKey(ownKeys.up)}${formatKey(ownKeys.down)}`, 'navigate'],
      [formatKey(ownKeys.enter), 'select'],
    ]);

    let sourceMessage: string | undefined;
    if (source.status === 'error') {
      sourceMessage =
        source.error instanceof Error && source.error.message
          ? source.error.message
          : 'Search failed';
    }

    // Only the idle state carries a rejected choice's error.
    let error;
    if (state.status === 'idle' && state.error !== undefined) {
      error = theme.style.error(state.error);
    } else if (sourceMessage) {
      error = theme.style.error(sourceMessage);
    } else if (batch.length === 0 && searchTerm !== '' && status === 'idle') {
      error = theme.style.error('No results found');
    }

    if (status === 'done' && active) {
      return theme.style.statusLine({
        prefix,
        message,
        answer: theme.style.answer(active.short),
      });
    }
    const searchStr = theme.style.searchTerm(searchTerm);

    const header = theme.style.statusLine({
      prefix,
      message,
      answer: searchStr,
    });
    const body = [
      error ?? page,
      ' ',
      active?.description ? theme.style.description(active.description) : '',
      helpLine,
    ]
      .filter(Boolean)
      .join('\n')
      .trimEnd();

    return [header, body];
  },
);

export { Separator } from '@inquirer/core';
