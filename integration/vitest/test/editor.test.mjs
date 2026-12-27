import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { screen } from '@inquirer/testing/vitest';
import { askPoem } from '@inquirer/consumer-fixture/editor';

// If the installed `@inquirer/external-editor` were not mocked, the prompt
// would spawn this script and answer with the text it writes to the temp file.
// Quoted so a runtime path with spaces still parses as one word. `VISUAL` wins
// over `EDITOR` in the external editor, so it is cleared: a local run with
// `$VISUAL` set must not launch that editor either.
const fakeEditor = fileURLToPath(new URL('./fake-editor.mjs', import.meta.url));
delete process.env.VISUAL;
process.env.EDITOR = `"${process.execPath}" "${fakeEditor}"`;

describe('editor consumer', () => {
  it(
    'captures the editor text instead of spawning an editor',
    { timeout: 5000 },
    async () => {
      const answer = askPoem();

      expect(screen.getScreen()).toContain('Write a poem');

      // enter opens the (mocked) editor; its text is buffered until enter.
      screen.keypress('enter');
      screen.type('roses are red');
      screen.keypress('enter');

      expect(await answer).toBe('roses are red');
    },
  );
});
