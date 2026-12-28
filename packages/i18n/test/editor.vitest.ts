import { describe, it, expect } from 'vitest';
import { screen } from '@inquirer/testing/vitest';

// Import AFTER @inquirer/testing/vitest to ensure mocks are applied
import * as es from '@inquirer/i18n/es';
import * as fr from '@inquirer/i18n/fr';
import * as pt from '@inquirer/i18n/pt';
import * as zh from '@inquirer/i18n/zh';

// The localized subpaths a user pins a language through (`@inquirer/i18n/fr`
// and friends); each one carries the strings of its language. A new locale
// adds an entry here and to the exports map of package.json.
const locales = [
  { name: 'es', editor: es.editor, strings: es.locale },
  { name: 'fr', editor: fr.editor, strings: fr.locale },
  { name: 'pt', editor: pt.editor, strings: pt.locale },
  { name: 'zh', editor: zh.editor, strings: zh.locale },
];

describe('editor (every locale)', () => {
  it.each(locales)(
    '$name shows its localized launch help while idle',
    async ({ editor, strings }) => {
      const answer = editor({ message: 'Description?' });
      expect(screen.getScreen()).toContain(strings.editor.helpLaunch);

      screen.keypress('enter');
      screen.type('contents');
      screen.keypress('enter');
      await expect(answer).resolves.toBe('contents');
    },
  );

  it.each(locales)(
    '$name shows its localized validation error when the validator rejects without a message',
    async ({ editor, strings }) => {
      const answer = editor({
        message: 'Description?',
        validate: (value: string) => value === 'ok',
      });
      screen.keypress('enter');
      screen.type('no');
      screen.keypress('enter');
      await screen.next();
      expect(screen.getScreen()).toContain(strings.editor.validationError);

      // The prompt stays usable: the kept edits round-trip through a retry.
      screen.keypress('enter');
      screen.type('ok');
      screen.keypress('enter');
      await expect(answer).resolves.toBe('ok');
    },
  );
});

describe('editor (zh)', () => {
  it('after editing shows done state', async () => {
    const answer = zh.editor({ message: '请输入描述' });
    screen.keypress('enter');
    screen.type('编辑器内容');
    screen.keypress('enter');
    await answer;
    expect(screen.getScreen()).toMatchInlineSnapshot(`"✔ 请输入描述"`);
  });

  it('lets the theme override the localized validation error', async () => {
    const answer = zh.editor({
      message: '请输入描述',
      validate: (value: string) => value === 'ok',
      theme: { style: { validationError: 'Nope' } },
    });
    screen.keypress('enter');
    screen.type('no');
    screen.keypress('enter');
    await screen.next();
    expect(screen.getScreen()).toContain('Nope');

    screen.keypress('enter');
    screen.type('ok');
    screen.keypress('enter');
    await expect(answer).resolves.toBe('ok');
  });
});
