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
  keepKeyBuffer?: boolean;
};

export default createPrompt(
  <const Value>(config: SearchConfig<Value>, done: (value: Value) => void) => {
    const { pageSize = 7, validate = () => true } = config;
    const theme = useMemo(
      () => makeTheme<SearchTheme>(searchTheme, config.theme),
      [config.theme],
    );
    const [status, setStatus] = useState<Status>('loading');

    const [searchTerm, setSearchTerm] = useState<string>(config.initialValue ?? '');
    const [searchResults, setSearchResults] = useState<
      ReadonlyArray<Value | Choice<Value> | Separator>
    >([]);
    const [searchError, setSearchError] = useState<string>();
    const hasFetched = useRef(false);
    const defaultApplied = useRef(false);

    const prefix = usePrefix({
      status: status === 'validating' ? 'loading' : status,
      theme,
    });

    const { active, page } = useListPrompt({
      choices: searchResults,
      pageSize,
      loop: false,
      initialActive: (list) => {
        if (hasFetched.current && !defaultApplied.current && 'default' in config) {
          defaultApplied.current = true;
          return list.find(
            (item) => item.isSelectable() && item.value === config.default,
          );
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

        const color = isActive ? theme.style.highlight : (x: string) => x;
        const cursor = isActive ? theme.icon.cursor : ` `;
        return color(`${cursor} ${item.name}`);
      },
    });

    useEffect((rl) => {
      if (config.initialValue) {
        rl.write(config.initialValue);
      }
    }, []);

    useEffect(() => {
      const controller = new AbortController();

      setStatus('loading');
      setSearchError(undefined);

      const fetchResults = async () => {
        try {
          const results = await config.source(searchTerm || undefined, {
            signal: controller.signal,
          });

          if (!controller.signal.aborted) {
            hasFetched.current = true;
            setSearchError(undefined);
            // Shallow-copy so even a constant array returned by `source` triggers
            // re-normalization and resets the active cursor for the new batch.
            setSearchResults([...results]);
            setStatus('idle');
          }
        } catch (error: unknown) {
          if (!controller.signal.aborted) {
            const message =
              error instanceof Error && error.message ? error.message : 'Search failed';
            setSearchError(message);
            setSearchResults([]);
            setStatus('idle');
          }
        }
      };

      void fetchResults();

      return () => {
        controller.abort();
      };
    }, [searchTerm]);

    useKeypress(async (key, rl) => {
      if (status === 'validating') {
        rl.clearLine(0);
        rl.write(searchTerm);
        return;
      }
      if (isEnterKey(key)) {
        if (active && status === 'idle') {
          setStatus('validating');
          const isValid = await validate(active.value);
          setStatus('idle');

          if (isValid === true) {
            setStatus('done');
            done(active.value);
          } else if (active.name === searchTerm) {
            // The line event cleared readline's line; restore the rejected
            // term so the user can fix it instead of retyping it.
            rl.write(searchTerm);
            setSearchError(isValid || 'You must provide a valid value');
          } else {
            // Reset line with new search term
            rl.clearLine(0);
            rl.write(active.name);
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
        rl.clearLine(0);
        rl.write(searchTerm);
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
      return [prefix, message, theme.style.answer(active.short)]
        .filter(Boolean)
        .join(' ')
        .trimEnd();
    } else {
      searchStr = theme.style.searchTerm(searchTerm);
    }

    const header = [prefix, message, searchStr].filter(Boolean).join(' ').trimEnd();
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
  <const Value>(config: SearchConfig<Value>) => config.keepKeyBuffer ?? false,
);

export { Separator } from '@inquirer/core';
