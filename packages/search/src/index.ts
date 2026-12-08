import {
  createPrompt,
  useMemo,
  useState,
  useKeypress,
  usePrefix,
  useEffect,
  useRef,
  isDownKey,
  isEnterKey,
  isTabKey,
  isUpKey,
  Separator,
  makeTheme,
  type Theme,
  type Status,
} from '@inquirer/core';
import { useListPrompt, type Choice } from '@inquirer/core/list';
import { styleText } from 'node:util';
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
  default?: NoInfer<Value>;
  initialValue?: string;
  theme?: PartialDeep<Theme<SearchTheme>>;
};

type SearchResults<Value> = ReadonlyArray<Value | Choice<Value> | Separator>;

type FetchState<Value> = {
  status: Status;
  results: SearchResults<Value>;
  error: string | undefined;
};

// Capture the real queueMicrotask at module load time so initial sync fetches
// still settle under mocked clocks (e.g. vi.useFakeTimers()).
const nativeQueueMicrotask = globalThis.queueMicrotask;
const EMPTY_RESULTS: ReadonlyArray<never> = [];

function isThenable<T>(value: unknown): value is PromiseLike<T> {
  return (
    (typeof value === 'object' || typeof value === 'function') &&
    value !== null &&
    'then' in value &&
    typeof value.then === 'function'
  );
}

function sameElements<T>(a: ReadonlyArray<T>, b: ReadonlyArray<T>): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (!Object.is(a[i], b[i])) return false;
  }
  return true;
}

export default createPrompt(
  <const Value>(config: SearchConfig<Value>, done: (value: Value) => void) => {
    const { pageSize = 7, validate = () => true } = config;
    const theme = useMemo(
      () => makeTheme<SearchTheme>(searchTheme, config.theme),
      [config.theme],
    );
    const [searchTerm, setSearchTerm] = useState<string>(config.initialValue ?? '');
    const [{ status, results: searchResults, error: searchError }, setFetchState] =
      useState<FetchState<Value>>({
        status: 'loading',
        results: EMPTY_RESULTS,
        error: undefined,
      });
    const hasFetched = useRef(false);
    const defaultApplied = useRef(false);

    const prefix = usePrefix({
      status: status === 'validating' ? 'loading' : status,
      theme,
    });

    const { choices, active, page } = useListPrompt({
      choices: searchResults,
      pageSize,
      loop: false,
      initialActive: (list) => {
        if (hasFetched.current && !defaultApplied.current && 'default' in config) {
          defaultApplied.current = true;
          return list.find((item) => item.value === config.default && !item.disabled);
        }
        return undefined;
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

    useEffect(() => {
      let aborted = false;
      let controller: AbortController | undefined;
      const opt = {
        get signal() {
          if (!controller) {
            controller = new AbortController();
            if (aborted) controller.abort();
          }
          return controller.signal;
        },
      };
      const abort = () => {
        aborted = true;
        controller?.abort();
      };

      const isFirstFetch = !hasFetched.current;

      const applyResults = (results: SearchResults<Value>) => {
        hasFetched.current = true;
        if (isFirstFetch && results.length === 0 && 'default' in config) {
          defaultApplied.current = true;
        }

        const unchanged = !isFirstFetch && sameElements(results, searchResults);
        // Shallow-copy changed batches so mutations to a reused array from `source`
        // are detected next time; keep `searchResults` by reference when unchanged
        // so `useListPrompt` skips re-normalizing the list.
        const nextResults = unchanged
          ? searchResults
          : results.length === 0
            ? EMPTY_RESULTS
            : results.slice();

        // Always emit a new state object so the post-fetch render still fires
        // (keeping async render hooks like `screen.next()` consistent).
        setFetchState({ status: 'idle', results: nextResults, error: undefined });
        if (unchanged) {
          choices.find((c) => !c.disabled)?.setActive();
        }
      };

      const applyError = (error: unknown) => {
        const message =
          error instanceof Error && error.message ? error.message : 'Search failed';
        setFetchState({ status: 'idle', results: EMPTY_RESULTS, error: message });
      };

      // On initial mount `useEffect` runs outside a keypress batch; defer sync
      // settlement by one microtask so callers awaiting the first post-fetch
      // render (e.g. `screen.next()`) still observe settled choices asynchronously.
      const settle = (fn: () => void) => {
        if (isFirstFetch) {
          nativeQueueMicrotask(() => {
            if (!aborted) fn();
          });
        } else {
          fn();
        }
      };

      try {
        const raw = config.source(searchTerm || undefined, opt);
        if (!isThenable<SearchResults<Value>>(raw)) {
          settle(() => applyResults(raw));
          return abort;
        }

        setFetchState((prev) =>
          prev.status === 'loading' && prev.error === undefined
            ? prev
            : { ...prev, status: 'loading', error: undefined },
        );
        raw.then(
          (results) => {
            if (!aborted) applyResults(results);
          },
          (error: unknown) => {
            if (!aborted) applyError(error);
          },
        );
      } catch (error: unknown) {
        settle(() => applyError(error));
      }

      return abort;
    }, [searchTerm]);

    useKeypress(async (key, rl) => {
      if (status === 'validating') {
        rl.clearLine(0);
        rl.write(searchTerm);
        return;
      }
      if (isEnterKey(key)) {
        if (active && status === 'idle') {
          setFetchState((prev) => ({ ...prev, status: 'validating' }));
          const isValid = await validate(active.value);

          if (isValid === true) {
            setFetchState((prev) => ({ ...prev, status: 'done' }));
            done(active.value);
          } else if (active.name === searchTerm) {
            // The line event cleared readline's line; restore the rejected
            // term so the user can fix it instead of retyping it.
            rl.write(searchTerm);
            setFetchState((prev) => ({
              ...prev,
              status: 'idle',
              error: isValid || 'You must provide a valid value',
            }));
          } else {
            // Reset line with new search term
            rl.clearLine(0);
            rl.write(active.name);
            setFetchState((prev) => ({ ...prev, status: 'idle' }));
            setSearchTerm(active.name);
          }
        } else {
          // Reset the readline line value to the previous value. On line event, the value
          // get cleared, forcing the user to re-enter the value instead of fixing it.
          rl.write(searchTerm);
        }
      } else if (isTabKey(key) && active) {
        rl.clearLine(0); // Remove the tab character.
        rl.write(active.name);
        setSearchTerm(active.name);
      } else if (status !== 'loading' && (isUpKey(key) || isDownKey(key))) {
        if (rl.line !== searchTerm) {
          rl.clearLine(0);
          rl.write(searchTerm);
        }
        if (isUpKey(key)) {
          active?.prev().setActive();
        } else {
          active?.next().setActive();
        }
      } else {
        setSearchTerm(rl.line);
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

    let error;
    if (searchError) {
      error = theme.style.error(searchError);
    } else if (searchResults.length === 0 && searchTerm !== '' && status === 'idle') {
      error = theme.style.error('No results found');
    }

    let searchStr;
    if (status === 'done' && active) {
      return theme.style.statusLine({
        prefix,
        message,
        answer: theme.style.answer(active.short),
      });
    } else {
      searchStr = theme.style.searchTerm(searchTerm);
    }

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
