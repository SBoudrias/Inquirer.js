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

type SearchState<Value> = {
  status: Status;
  searchTerm: string;
  searchResults: ReadonlyArray<Value | Choice<Value> | Separator>;
  searchError: string | undefined;
};

// Capture the real queueMicrotask at module load time so initial sync fetches
// still settle under mocked clocks (e.g. vi.useFakeTimers()).
const nativeQueueMicrotask = globalThis.queueMicrotask;
const defaultValidate = () => true;
const EMPTY_RESULTS: ReadonlyArray<never> = [];
const KEYS_HELP_TIP: Array<[string, string]> = [
  ['↑↓', 'navigate'],
  ['⏎', 'select'],
];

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
    const { pageSize = 7, validate = defaultValidate } = config;
    const theme = useMemo(
      () => makeTheme<SearchTheme>(searchTheme, config.theme),
      [config.theme],
    );
    const [{ status, searchTerm, searchResults, searchError }, setState] = useState<
      SearchState<Value>
    >(() => ({
      status: 'loading',
      searchTerm: config.initialValue ?? '',
      searchResults: EMPTY_RESULTS,
      searchError: undefined,
    }));
    const hasFetched = useRef(false);
    const defaultApplied = useRef(false);

    const prefix = usePrefix({
      status: status === 'validating' ? 'loading' : status,
      theme,
    });

    const needsDefault =
      hasFetched.current && !defaultApplied.current && 'default' in config;

    const { choices, active, page } = useListPrompt<Value>({
      choices: searchResults,
      pageSize,
      loop: false,
      ...(needsDefault
        ? {
            initialActive: (list) => {
              defaultApplied.current = true;
              for (const item of list) {
                if (item.value === config.default && !item.disabled) {
                  return item;
                }
              }
              return undefined;
            },
          }
        : {}),
      renderItem({ item, isActive }) {
        if (Separator.isSeparator(item)) {
          return ` ${item.separator}`;
        }

        if (item.disabled) {
          const disabledLabel =
            typeof item.disabled === 'string' ? item.disabled : '(disabled)';
          return theme.style.disabled(`${item.name} ${disabledLabel}`);
        }

        if (isActive) {
          return theme.style.highlight(`${theme.icon.cursor} ${item.name}`);
        }
        return `  ${item.name}`;
      },
    });

    const listRef = useRef<{ choices: typeof choices; active: typeof active }>();
    if (listRef.current === undefined) {
      listRef.current = { choices, active };
    } else {
      listRef.current.choices = choices;
      listRef.current.active = active;
    }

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
          if (controller === undefined) {
            controller = new AbortController();
            if (aborted) {
              controller.abort();
            }
          }
          return controller.signal;
        },
      };

      const applyResults = (
        results: ReadonlyArray<Value | Choice<Value> | Separator>,
      ) => {
        const isFirstFetch = !hasFetched.current;
        hasFetched.current = true;
        if (isFirstFetch && results.length === 0 && 'default' in config) {
          defaultApplied.current = true;
        }

        const batch = { unchanged: false };
        setState((prev) => {
          let nextResults: ReadonlyArray<Value | Choice<Value> | Separator>;
          if (results.length === 0) {
            nextResults = EMPTY_RESULTS;
            batch.unchanged = prev.searchResults === EMPTY_RESULTS;
          } else if (!isFirstFetch && sameElements(results, prev.searchResults)) {
            nextResults = prev.searchResults;
            batch.unchanged = true;
          } else {
            // Shallow-copy so mutations to a reused array from `source` are
            // detected on the next batch.
            nextResults = results.slice();
          }

          // Always emit a new state object so the post-fetch render still fires
          // (keeping async render hooks like `screen.next()` consistent), while
          // preserving `prev.searchResults` by reference so `useListPrompt`
          // skips re-normalizing unchanged items.
          return {
            ...prev,
            status: 'idle',
            searchResults: nextResults,
            searchError: undefined,
          };
        });

        if (batch.unchanged && listRef.current !== undefined) {
          const { choices: currentChoices, active: currentActive } = listRef.current;
          if (currentActive !== undefined) {
            for (const choice of currentChoices) {
              if (!choice.disabled) {
                if (choice !== currentActive) {
                  choice.setActive();
                }
                break;
              }
            }
          }
        }
      };

      const handleError = (error: unknown) => {
        if (aborted || controller?.signal.aborted) return;
        const message =
          error instanceof Error && error.message ? error.message : 'Search failed';
        setState((prev) => ({
          ...prev,
          status: 'idle',
          searchResults: EMPTY_RESULTS,
          searchError: message,
        }));
      };

      const cleanup = () => {
        aborted = true;
        controller?.abort();
      };

      const isInitialFetch = !hasFetched.current;

      let rawResults:
        | ReadonlyArray<Value | Choice<Value> | Separator>
        | Promise<ReadonlyArray<Value | Choice<Value> | Separator>>;
      try {
        rawResults = config.source(searchTerm || undefined, opt);
      } catch (error: unknown) {
        if (isInitialFetch) {
          nativeQueueMicrotask(() => {
            handleError(error);
          });
        } else {
          handleError(error);
        }
        return cleanup;
      }

      if (!isThenable<ReadonlyArray<Value | Choice<Value> | Separator>>(rawResults)) {
        if (isInitialFetch) {
          // On initial mount, `useEffect` runs outside a keypress batch; defer
          // by one microtask so callers awaiting the first post-fetch render
          // (e.g. `screen.next()`) observe the settled choices asynchronously.
          const syncResults = rawResults;
          nativeQueueMicrotask(() => {
            if (!aborted && !controller?.signal.aborted) {
              applyResults(syncResults);
            }
          });
        } else {
          applyResults(rawResults);
        }
        return cleanup;
      }

      setState((prev) =>
        prev.status === 'loading' && prev.searchError === undefined
          ? prev
          : { ...prev, status: 'loading', searchError: undefined },
      );

      rawResults.then(
        (results) => {
          if (!aborted && !controller?.signal.aborted) {
            applyResults(results);
          }
        },
        (error: unknown) => {
          handleError(error);
        },
      );

      return cleanup;
    }, [searchTerm]);

    useKeypress((key, rl): void | Promise<void> => {
      if (status === 'validating') {
        if (rl.line !== searchTerm) {
          rl.clearLine(0);
          rl.write(searchTerm);
        }
        return undefined;
      }
      if (isEnterKey(key)) {
        if (active && status === 'idle') {
          const applyValidation = (isValid: boolean | string) => {
            if (isValid === true) {
              setState((prev) =>
                prev.status === 'done' ? prev : { ...prev, status: 'done' },
              );
              done(active.value);
            } else if (active.name === searchTerm) {
              // The line event cleared readline's line; restore the rejected
              // term so the user can fix it instead of retyping it.
              rl.write(searchTerm);
              const errorMessage = isValid || 'You must provide a valid value';
              setState((prev) => ({
                ...prev,
                status: 'idle',
                searchError: errorMessage,
              }));
            } else {
              // Reset line with new search term
              rl.clearLine(0);
              rl.write(active.name);
              setState((prev) => ({
                ...prev,
                status: 'idle',
                searchTerm: active.name,
              }));
            }
          };

          const validationResult = validate(active.value);
          if (isThenable<boolean | string>(validationResult)) {
            setState((prev) =>
              prev.status === 'validating' ? prev : { ...prev, status: 'validating' },
            );
            return Promise.resolve(validationResult).then(applyValidation);
          }

          applyValidation(validationResult);
        } else {
          // Reset the readline line value to the previous value. On line event, the value
          // get cleared, forcing the user to re-enter the value instead of fixing it.
          rl.write(searchTerm);
        }
      } else if (isTabKey(key) && active) {
        rl.clearLine(0); // Remove the tab character.
        rl.write(active.name);
        if (active.name !== searchTerm) {
          setState((prev) => ({ ...prev, searchTerm: active.name }));
        }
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
      } else if (rl.line !== searchTerm) {
        const nextTerm = rl.line;
        setState((prev) =>
          prev.searchTerm === nextTerm ? prev : { ...prev, searchTerm: nextTerm },
        );
      }
      return undefined;
    });

    const message = theme.style.message(
      config.message,
      status === 'validating' ? 'loading' : status,
    );

    if (status === 'done' && active) {
      const answer = theme.style.answer(active.short);
      let line = prefix;
      if (message) line = line ? `${line} ${message}` : message;
      if (answer) line = line ? `${line} ${answer}` : answer;
      return line.trimEnd();
    }

    const helpLine = theme.style.keysHelpTip(KEYS_HELP_TIP);

    let error;
    if (searchError) {
      error = theme.style.error(searchError);
    } else if (searchResults.length === 0 && searchTerm !== '' && status === 'idle') {
      error = theme.style.error('No results found');
    }

    const searchStr = theme.style.searchTerm(searchTerm);

    let header = prefix;
    if (message) header = header ? `${header} ${message}` : message;
    if (searchStr) header = header ? `${header} ${searchStr}` : searchStr;
    header = header.trimEnd();

    const content = error ?? page;
    const description = active?.description
      ? theme.style.description(active.description)
      : '';
    let body = content ? `${content}\n ` : ' ';
    if (description) body += `\n${description}`;
    if (helpLine) body += `\n${helpLine}`;
    body = body.trimEnd();

    return [header, body];
  },
);

export { Separator } from '@inquirer/core';
