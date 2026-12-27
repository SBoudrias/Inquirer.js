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
import type { Theme, Status } from '@inquirer/core';
import { useListPrompt } from '@inquirer/core/list';
import type { Choice } from '@inquirer/core/list';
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
  loop?: boolean;
  default?: NoInfer<Value>;
  initialValue?: string;
  theme?: PartialDeep<Theme<SearchTheme>>;
};

type SearchResults<Value> = ReadonlyArray<Value | Choice<Value> | Separator>;

// Submission flow state, separate from the source subscription: a pending
// or rejected `validate()` run. The error clears on a query edit or a
// selection change.
type SubmissionState = {
  status: 'idle' | 'validating' | 'done';
  error: string | undefined;
};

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
    const [searchTerm, setSearchTerm] = useState<string>(config.initialValue ?? '');
    const [submission, setSubmission] = useState<SubmissionState>({
      status: 'idle',
      error: undefined,
    });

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
      submission.status === 'idle' && source.status === 'pending'
        ? 'loading'
        : submission.status;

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

    // Clear the rejected choice's error in the same render as the edit
    // or cursor movement so the newly active choice is visible.
    const clearValidationError = () => {
      setSubmission((prev) =>
        prev.error === undefined ? prev : { ...prev, error: undefined },
      );
    };

    const updateSearchTerm = (next: string) => {
      setSearchTerm(next);
      clearValidationError();
    };

    useKeypress(async (key, rl) => {
      // Rewrite readline's line when a key landed in it that does not belong to the
      // term: the tab character, or any key pressed while validating.
      const replaceLine = (next: string) => {
        rl.clearLine(0);
        rl.write(next);
      };

      if (submission.status === 'validating') {
        replaceLine(searchTerm);
        return;
      }
      if (status === 'loading' && isTabKey(key)) {
        // Undo just the tab readline inserted, keeping the cursor in place.
        // Shift+Tab (and other tab variants) insert nothing to undo.
        if (rl.line !== searchTerm) {
          rl.write('', { name: 'backspace' });
        }
        return;
      }
      if (isEnterKey(key)) {
        if (active && status === 'idle') {
          setSubmission({ status: 'validating', error: undefined });
          const isValid = await validate(active.value);

          if (isValid === true) {
            setSubmission({ status: 'done', error: undefined });
            done(active.value);
          } else if (active.name === searchTerm) {
            // The line event cleared readline's line, unless keys pressed while
            // validating restored it; clear first so restoring the rejected term
            // does not duplicate it.
            rl.clearLine(0);
            rl.write(searchTerm);
            setSubmission({
              status: 'idle',
              error: isValid || 'You must provide a valid value',
            });
          } else {
            // Reset line with new search term
            rl.clearLine(0);
            rl.write(active.name);
            setSubmission({ status: 'idle', error: undefined });
            updateSearchTerm(active.name);
          }
        } else {
          // Reset the readline line value to the previous value. On line event, the value
          // get cleared, forcing the user to re-enter the value instead of fixing it.
          rl.write(searchTerm);
        }
      } else if (isTabKey(key)) {
        const completion = active?.name;
        if (completion === undefined || completion === searchTerm) {
          // Nothing to complete: undo just the tab readline inserted, keeping
          // the cursor in place. Shift+Tab (and other tab variants) insert
          // nothing to undo.
          if (rl.line !== searchTerm) {
            rl.write('', { name: 'backspace' });
          }
        } else {
          replaceLine(completion);
          updateSearchTerm(completion);
        }
      } else if (status !== 'loading' && (isUpKey(key) || isDownKey(key))) {
        if (rl.line !== searchTerm) {
          rl.clearLine(0);
          rl.write(searchTerm);
        }
        const target = isUpKey(key) ? active?.prev() : active?.next();
        if (target && target !== active) {
          target.setActive();
          clearValidationError();
        }
      } else {
        updateSearchTerm(rl.line);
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

    let sourceMessage: string | undefined;
    if (source.status === 'error') {
      sourceMessage =
        source.error instanceof Error && source.error.message
          ? source.error.message
          : 'Search failed';
    }

    let error;
    if (submission.error !== undefined) {
      error = theme.style.error(submission.error);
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
