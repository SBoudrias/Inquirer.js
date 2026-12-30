import { createPrompt, useKeypress, usePrefix, matchKeypress } from '@inquirer/core';

const loader = createPrompt((_config, done: (value: void) => void) => {
  const prefix = usePrefix({ status: 'loading' });

  useKeypress((key) => {
    if (matchKeypress(key, 'enter')) {
      done();
    }
  });

  return `${prefix} Press enter to exit`;
});

const demo = async (): Promise<void> => {
  await loader({}, { clearPromptOnDone: true });
};

if (import.meta.url.startsWith('file:') && process.argv[1] === import.meta.filename) {
  await demo();
}

export default demo;
