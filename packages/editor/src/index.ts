import { editAsync } from '@inquirer/external-editor';
import type { FileOptions } from '@inquirer/external-editor';
import {
  createPrompt,
  useEffect,
  useMemo,
  useRef,
  useState,
  useKeypress,
  useBusy,
  usePrefix,
  isEnterKey,
  makeTheme,
} from '@inquirer/core';
import type { Theme, Status } from '@inquirer/core';
import type { PartialDeep, InquirerReadline } from '@inquirer/type';

type EditorTheme = {
  validationFailureMode: 'keep' | 'clear';
  style: {
    validationError: string;
  };
};

const editorTheme: EditorTheme = {
  validationFailureMode: 'keep',
  style: {
    validationError: 'A valid value must be provided',
  },
};

type EditorConfig = {
  message: string;
  default?: string | undefined;
  postfix?: string;
  waitForUserInput?: boolean;
  validate?: (value: string) => boolean | string | Promise<string | boolean>;
  file?: FileOptions;
  theme?: PartialDeep<Theme<EditorTheme>>;
};

export default createPrompt<string, EditorConfig>(
  (config, done) => {
    const {
      waitForUserInput = true,
      file: { postfix = config.postfix ?? '.txt', ...fileProps } = {},
      validate = () => true,
    } = config;
    const theme = useMemo(
      () => makeTheme<EditorTheme>(editorTheme, config.theme),
      [config.theme],
    );

    const [status, setStatus] = useState<Status>('idle');
    const [value = '', setValue] = useState<string | undefined>(config.default);
    const [errorMsg, setError] = useState<string>();

    const prefix = usePrefix({ status, theme });

    const isEditorOpen = useRef(false);

    // While the edited answer validates, the prompt takes no key.
    useBusy(status !== 'idle');

    async function startEditor(rl: InquirerReadline) {
      // Pausing the readline below doesn't stop the keys that arrived in the same
      // chunk, so a second Enter in it would open another editor.
      if (isEditorOpen.current) return;
      isEditorOpen.current = true;

      // The readline can close while the editor is open: the prompt was aborted
      // through its signal, or piped stdin ended. Resuming a closed readline
      // throws ERR_USE_AFTER_CLOSE, so only resume it if it is still open.
      const rlState = { closed: false };
      const onClose = () => {
        rlState.closed = true;
      };
      rl.on('close', onClose);
      rl.pause();

      let answer: string;
      try {
        answer = await editAsync(value, { postfix, ...fileProps });
      } catch (error: unknown) {
        // Only the external editor failed here: resume the readline so the user
        // can retry, and surface the error.
        if (!rlState.closed) rl.resume();
        setError(String(error));
        return;
      } finally {
        isEditorOpen.current = false;
        rl.removeListener('close', onClose);
      }

      if (!rlState.closed) {
        rl.resume();
      } else if (!('readableEnded' in rl.input && rl.input.readableEnded)) {
        // The readline closed because the prompt settled while the editor was
        // open (aborted, or interrupted): the edited text has nowhere to go.
        // Piped stdin ending is the other close case: the prompt stays alive
        // and settles with the edited text on its own.
        return;
      }

      setStatus('loading');

      // Validation can fail two ways — the validator returning false/an error
      // message, or throwing — and the user's edits deserve the same treatment
      // in both: kept for the next editing round in 'keep' mode, reset to the
      // config default in 'clear' mode. Applying this on throw too is what
      // makes the editor reopen with the edited value instead of silently
      // dropping it.
      const validationFailed = (errorMsg: string) => {
        setValue(theme.validationFailureMode === 'clear' ? config.default : answer);
        setError(errorMsg);
        setStatus('idle');
      };

      try {
        const isValid = await validate(answer);
        if (isValid === true) {
          setStatus('done');
          done(answer);
        } else {
          validationFailed(isValid || theme.style.validationError);
        }
      } catch (error: unknown) {
        // The readline was already resumed above, before validation started, so
        // there is nothing to resume here — and it may already be closed: an
        // abort settles the prompt while a submitted answer is still
        // validating. Resuming the closed readline there would raise an
        // unhandled ERR_USE_AFTER_CLOSE after the caller already handled the
        // abort. Surface the error and let the user retry instead.
        validationFailed(String(error));
      }
    }

    useEffect((rl) => {
      if (!waitForUserInput) {
        void startEditor(rl);
      }
    }, []);

    useKeypress((key, rl) => {
      // While the editor is open, a key that ends the input (typed in the same
      // chunk as the Enter that opened it) is ignored: the edit goes on. A busy
      // prompt would let it through.
      if (isEditorOpen.current) {
        key.preventDefault();
        return;
      }
      if (isEnterKey(key)) {
        void startEditor(rl);
      }
    });

    const message = theme.style.message(config.message, status);
    let helpTip: string | undefined;
    if (status === 'idle') {
      helpTip = theme.style.keysHelpTip([['⏎', 'launch your editor']]);
    }

    const error = errorMsg && status !== 'done' ? theme.style.error(errorMsg) : '';

    return [
      theme.style.statusLine({ prefix, message }),
      [error, helpTip].filter(Boolean).join('\n'),
    ];
  },
  // The answer is edited in the external editor: readline has no line to edit.
  { editableLine: false },
);
