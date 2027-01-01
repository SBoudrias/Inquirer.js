import {
  createPrompt,
  useMemo,
  useState,
  useKeypress,
  usePrefix,
  useEffect,
  useRef,
  useAsyncSource,
  isDownKey,
  isEnterKey,
  isTabKey,
  isUpKey,
  Separator,
  makeTheme,
} from '@inquirer/core';
import type { Theme, Status, KeypressEvent } from '@inquirer/core';
import { useListPrompt } from '@inquirer/core/list';
import type { Choice } from '@inquirer/core/list';
import { stripVTControlCharacters, styleText } from 'node:util';
import figures from '@inquirer/figures';
import type { PartialDeep, InquirerReadline, PositiveInteger } from '@inquirer/type';

type SearchTheme = {
  icon: { cursor: string };
  style: {
    disabled: (text: string) => string;
    searchTerm: (text: string) => string;
    description: (text: string) => string;
  };
  i18n: { disabledError: string };
};

const searchTheme: SearchTheme = {
  icon: { cursor: figures.pointer },
  style: {
    disabled: (text: string) => styleText('dim', text),
    searchTerm: (text: string) => styleText('cyan', text),
    description: (text: string) => styleText('cyan', text),
  },
  i18n: { disabledError: 'This option is disabled and cannot be selected.' },
};

type SearchConfig<Value = string, PageSize extends number = number> = {
  message: string;
  source: (
    term: string | undefined,
    opt: { signal: AbortSignal },
  ) =>
    | ReadonlyArray<Value | Choice<Value> | Separator>
    | Promise<ReadonlyArray<Value | Choice<Value> | Separator>>;
  validate?: (value: Value) => boolean | string | Promise<string | boolean>;
  pageSize?: PositiveInteger<PageSize>;
  loop?: boolean;
  default?: NoInfer<Value>;
  initialValue?: string;
  theme?: PartialDeep<Theme<SearchTheme>>;
};

type SearchResults<Value> = ReadonlyArray<Value | Choice<Value> | Separator>;

// The error for a value Enter submitted and the prompt refused: the message
// `validate()` gave, or the disabled error.
type Rejection = { value: unknown; message: string };

// Flow state of the prompt: the query the source searches on, and the
// submission of the active choice — idle, validating a `validate()` run, or
// done. Only the idle state carries an error, so a validating or done prompt
// cannot hold a rejected choice's error; the source subscription
// (`useAsyncSource`) and the list (`useListPrompt`) keep their own state.
//
// The done state holds the label of the choice Enter confirmed: a batch that
// settles during `validate()` can make another choice active.
type SearchState =
  | { status: 'idle'; term: string; error: Rejection | undefined }
  | { status: 'validating'; term: string }
  | { status: 'done'; term: string; answer: string };

// Transitions rather than keys: `input` is a new query, which also dismisses
// the previous query's rejection or validation; `navigate` moves the cursor
// to another choice and dismisses the rejected choice's error.
type SearchAction =
  | { type: 'input'; term: string }
  | { type: 'navigate' }
  | { type: 'submit' }
  | { type: 'accept'; answer: string }
  | { type: 'reject'; error: Rejection };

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
      return state.status === 'validating'
        ? { status: 'done', term: state.term, answer: action.answer }
        : state;
    case 'reject':
      // From validating: `validate()` refused the choice. From idle: Enter
      // on a disabled choice, refused before any validation.
      return { status: 'idle', term: state.term, error: action.error };
    default:
      return state;
  }
}

// Shared only while no batch has settled yet (mount, or an errored source):
// settled batches are always fresh arrays, so `useListPrompt` treats each
// one as a new batch (resetting the cursor and re-running `initialActive`).
const EMPTY_RESULTS: ReadonlyArray<never> = [];

// A choice name can carry terminal styling, which belongs to the display
// only: the term compared with the active choice, written to readline and
// handed to `source` is the plain text of the name.
//
// The screen renderer composes what it paints, so a name typed with a
// decomposed accent is the same text as the composed choice name it
// shows. Compare the two in one form; the text itself stays untouched.
function isSameTerm(name: string, term: string): boolean {
  return name.normalize() === term.normalize();
}

// Whether `line` is the term with one character inserted anywhere: the key
// just typed, wherever the cursor was. Past the first difference, skipping
// that one character must give the rest of the term.
function isOneInsertion(line: string, term: string): boolean {
  if (line.length !== term.length + 1) return false;
  let i = 0;
  while (i < term.length && line[i] === term[i]) i++;
  return line.slice(i + 1) === term.slice(i);
}

// Make readline's line the term, after readline applied a key to it that does
// not belong there. Most callers put the prompt's own term back; the Tab
// completion and a rejected choice's name write a new term the same way.
function restoreLine(rl: InquirerReadline, term: string): void {
  if (isOneInsertion(rl.line, term)) {
    // A typed character (a tab): remove just it, so the cursor stays in place.
    rl.write('', { name: 'backspace' });
  }
  // Anything else puts the whole line back, which moves the cursor to the end.
  if (rl.line !== term) {
    rl.clearLine(0);
    rl.write(term);
  }
}

// The plain name of the active choice that Tab completes the term to, or
// `undefined` when there is nothing to complete: no active choice, or the
// term already is its name.
function tabCompletion(
  active: { name: string } | undefined,
  term: string,
): string | undefined {
  const completion = active && stripVTControlCharacters(active.name);
  return completion === undefined || isSameTerm(completion, term)
    ? undefined
    : completion;
}

// The choice an up or down key moves the cursor to, or `undefined` when the
// cursor stays: no active choice, or the list cannot move past it. The cursor
// lands on disabled choices too; Enter on one shows the disabled error.
function adjacentChoice<Item extends { prev: () => Item; next: () => Item }>(
  active: Item | undefined,
  key: KeypressEvent,
): Item | undefined {
  const target = isUpKey(key) ? active?.prev() : active?.next();
  return target === active ? undefined : target;
}

// The prompt's status: the state's own status, except that an idle prompt
// whose shown batch does not answer the term yet is loading. While loading,
// typing still changes the term and Tab and up/down do nothing; while
// validating, the keypress handler ignores every key.
//
// A synchronous source is loading for the one microtask its batch takes to
// settle; the prefix waits before it shows a spinner, so that frame paints
// as idle.
function promptStatus(state: SearchState, source: { pending: boolean }): Status {
  return state.status === 'idle' && source.pending ? 'loading' : state.status;
}

// The rejected choice's error, while the active choice still has the rejected
// value. A batch that settles around `validate()` can put another choice
// under the cursor, or none: the screen then shows that list, so Enter never
// submits a choice hidden behind an error about another one.
function currentRejection(
  state: SearchState,
  active: { value: unknown } | undefined,
): string | undefined {
  if (state.status !== 'idle' || state.error === undefined) return undefined;
  return active !== undefined && Object.is(active.value, state.error.value)
    ? state.error.message
    : undefined;
}

// The styled error shown in place of the choices, by precedence: the rejected
// choice's error (`currentRejection`), then a failed source, then a search
// that came back empty.
function errorMessage(
  theme: Theme<SearchTheme>,
  rejection: string | undefined,
  source: { status: string; error: unknown },
  isEmptyResult: boolean,
): string | undefined {
  if (rejection !== undefined) {
    return theme.style.error(rejection);
  }
  if (source.status === 'error') {
    return theme.style.error(
      source.error instanceof Error && source.error.message
        ? source.error.message
        : 'Search failed',
    );
  }
  if (isEmptyResult) {
    return theme.style.error('No results found');
  }
  return undefined;
}

export default createPrompt(
  <const Value, PageSize extends number = number>(
    config: SearchConfig<Value, PageSize>,
    done: (value: Value) => void,
  ) => {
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

    const status = promptStatus(state, source);
    // The search settled on a non-empty term with nothing to show.
    const isEmptyResult = batch.length === 0 && searchTerm !== '' && status === 'idle';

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
          const disabledCursor = isActive ? theme.icon.cursor : '-';
          return theme.style.disabled(`${disabledCursor} ${item.name} ${disabledLabel}`);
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
      // Validate the choice, then complete the prompt with it, or reject it.
      // The term stays on readline's line; a rejected choice's name becomes
      // the new term.
      const submitChoice = async (selected: NonNullable<typeof active>) => {
        // `selected` reads the list's live data, which a batch settling during
        // `validate()` can refresh with another choice: validate, answer and
        // label the choice as it was when Enter submitted it.
        const choice = selected.toData();
        if (!selected.isSelectable()) {
          dispatch({
            type: 'reject',
            error: { value: choice.value, message: theme.i18n.disabledError },
          });
          return;
        }
        dispatch({ type: 'submit' });
        const isValid = await validate(choice.value);

        if (isValid === true) {
          dispatch({ type: 'accept', answer: choice.short });
          done(choice.value);
          return;
        }

        const name = stripVTControlCharacters(choice.name);
        if (isSameTerm(name, searchTerm)) {
          dispatch({
            type: 'reject',
            error: {
              value: choice.value,
              message: isValid || 'You must provide a valid value',
            },
          });
        } else {
          // Reset line with new search term
          restoreLine(rl, name);
          dispatch({ type: 'input', term: name });
        }
      };

      // `status` is this render's: each key renders before the next one in its
      // chunk runs, so it holds even when the keys arrived together.
      if (status === 'validating') {
        // While validating, keys reach neither the prompt nor readline: Ctrl+D
        // can't end the input, and the term stays on the line.
        key.preventDefault();
        return;
      }
      if (status === 'loading' && isTabKey(key)) {
        // Nothing to complete yet: the key never reaches the line.
        key.preventDefault();
        return;
      }
      if (isEnterKey(key)) {
        // The term stays on the line, to be edited if the choice is rejected
        // or there is nothing to submit.
        key.preventDefault();
        // While loading, the active choice is still the answer when the term
        // already is its name (Tab completed it, or it was typed out): the
        // answer is the same whatever the lookup returns.
        if (
          active &&
          (status === 'idle' ||
            isSameTerm(stripVTControlCharacters(active.name), searchTerm))
        ) {
          await submitChoice(active);
        }
      } else if (isTabKey(key)) {
        key.preventDefault();
        const completion = tabCompletion(active, searchTerm);
        if (completion !== undefined) {
          rl.clearLine(0);
          rl.write(completion);
          dispatch({ type: 'input', term: completion });
        }
      } else if (isUpKey(key) || isDownKey(key)) {
        key.preventDefault();
        if (status === 'idle') {
          const target = adjacentChoice(active, key);
          if (target) {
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
      ['↑↓', 'navigate'],
      ['⏎', 'select'],
    ]);

    if (state.status === 'done') {
      return theme.style.statusLine({
        prefix,
        message,
        answer: theme.style.answer(state.answer),
      });
    }

    const rejection = currentRejection(state, active);
    const error = errorMessage(theme, rejection, source, isEmptyResult);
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
