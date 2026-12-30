/// <reference types="vite/client" />

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { screen } from '@inquirer/testing/vitest';
import type { Locale } from '@inquirer/i18n';

// Import AFTER @inquirer/testing/vitest so its prompt mocks are applied first.
// The root entry is imported dynamically inside each test, after the locale env
// vars are stubbed and the module registry reset, so every test runs the
// auto-detection (and its memo) from a cold start.

const envVars = ['LANGUAGE', 'LC_ALL', 'LC_MESSAGES', 'LANG'] as const;

// Glob over every locale module so a new locale is exercised here without
// touching this file. `en.ts` re-exports the plain prompts and exports no
// `locale`, so it is filtered out below.
const localeModules = import.meta.glob<{ locale?: Locale }>('../src/locales/*.ts', {
  eager: true,
});

const locales = Object.entries(localeModules)
  .map(([path, mod]) => ({
    name: path.split('/').pop()!.replace('.ts', ''),
    strings: mod.locale,
  }))
  .filter((locale): locale is { name: string; strings: Locale } =>
    Boolean(locale.strings),
  );

describe('root entry point (public API)', () => {
  beforeEach(() => {
    for (const key of envVars) {
      vi.stubEnv(key, undefined);
    }
    vi.resetModules();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
    vi.restoreAllMocks();
  });

  it('routes every exported prompt through the detected locale', async () => {
    vi.stubEnv('LANG', 'fr_FR.UTF-8');
    const i18n = await import('../src/index.ts');

    const confirmAnswer = i18n.confirm({ message: 'Continuer?' });
    expect(screen.getScreen()).toContain('(O/n)');
    screen.keypress('enter');
    await expect(confirmAnswer).resolves.toBe(true);

    const inputAnswer = i18n.input({ message: 'Nom?' });
    screen.type('Ada');
    screen.keypress('enter');
    await expect(inputAnswer).resolves.toBe('Ada');

    const numberAnswer = i18n.number({ message: 'Âge?' });
    screen.type('36');
    screen.keypress('enter');
    await expect(numberAnswer).resolves.toBe(36);

    // password: masked text and the toggle help come from fr.ts.
    const passwordAnswer = i18n.password({ message: 'Mot de passe?' });
    expect(screen.getScreen()).toContain('[saisie masquée]');
    expect(screen.getScreen()).toContain('afficher/masquer');
    screen.type('hunter2');
    screen.keypress('enter');
    await expect(passwordAnswer).resolves.toBe('hunter2');

    const selectAnswer = i18n.select({
      message: 'Couleur?',
      choices: [{ value: 'rouge' }, { value: 'vert' }],
    });
    expect(screen.getScreen()).toContain('naviguer');
    expect(screen.getScreen()).toContain('sélectionner');
    screen.keypress('enter');
    await expect(selectAnswer).resolves.toBe('rouge');

    const checkboxAnswer = i18n.checkbox({
      message: 'Fruits?',
      choices: [{ value: 'pomme' }, { value: 'poire' }],
    });
    const help = screen.getScreen();
    expect(help).toContain('soumettre');
    expect(help).toContain('tout');
    expect(help).toContain('inverser');
    screen.keypress({ name: 'space' });
    screen.keypress('enter');
    await expect(checkboxAnswer).resolves.toEqual(['pomme']);

    const searchAnswer = i18n.search({
      message: 'Rechercher?',
      source: (term?: string) =>
        Promise.resolve(
          ['alpha', 'beta']
            .filter((value) => !term || value.includes(term))
            .map((value) => ({ value })),
        ),
    });
    await screen.next();
    expect(screen.getScreen()).toContain('naviguer');
    screen.keypress('enter');
    await expect(searchAnswer).resolves.toBe('alpha');

    const rawlistAnswer = i18n.rawlist({
      message: 'Action?',
      choices: [{ name: 'Créer', value: 'create' }],
    });
    screen.type('1');
    screen.keypress('enter');
    await expect(rawlistAnswer).resolves.toBe('create');

    const expandAnswer = i18n.expand({
      message: 'Écraser?',
      choices: [
        { key: 'o', name: 'oui', value: 'yes' },
        { key: 'n', name: 'non', value: 'no' },
      ],
    });
    screen.type('o');
    screen.keypress('enter');
    await expect(expandAnswer).resolves.toBe('yes');

    // editor: the launch help comes from fr.ts.
    const editorAnswer = i18n.editor({ message: 'Notes?' });
    expect(screen.getScreen()).toContain('ouvrir votre éditeur');
    screen.keypress('enter');
    screen.type('contenu');
    screen.keypress('enter');
    await expect(editorAnswer).resolves.toBe('contenu');
  });

  it.each(locales)(
    '$name: renders its help labels and masked text',
    async ({ name, strings }) => {
      vi.stubEnv('LANG', name);
      const i18n = await import('../src/index.ts');

      const passwordAnswer = i18n.password({ message: 'Password?' });
      expect(screen.getScreen()).toContain(strings.password.maskedText);
      expect(screen.getScreen()).toContain(strings.password.helpToggle);
      screen.type('s3cret');
      screen.keypress('enter');
      await expect(passwordAnswer).resolves.toBe('s3cret');

      const selectAnswer = i18n.select({
        message: 'Pick?',
        choices: [{ value: 'a' }, { value: 'b' }],
      });
      expect(screen.getScreen()).toContain(strings.select.helpNavigate);
      expect(screen.getScreen()).toContain(strings.select.helpSelect);
      screen.keypress('enter');
      await expect(selectAnswer).resolves.toBe('a');

      const searchAnswer = i18n.search({
        message: 'Search?',
        source: () => Promise.resolve([{ value: 'alpha' }]),
      });
      await screen.next();
      expect(screen.getScreen()).toContain(strings.search.helpNavigate);
      expect(screen.getScreen()).toContain(strings.search.helpSelect);
      screen.keypress('enter');
      await expect(searchAnswer).resolves.toBe('alpha');

      const checkboxAnswer = i18n.checkbox({
        message: 'Fruits?',
        choices: [{ value: 'pomme', name: 'pomme' }],
      });
      const help = screen.getScreen();
      expect(help).toContain(strings.checkbox.helpNavigate);
      expect(help).toContain(strings.checkbox.helpSelect);
      expect(help).toContain(strings.checkbox.helpSubmit);
      expect(help).toContain(strings.checkbox.helpAll);
      expect(help).toContain(strings.checkbox.helpInvert);
      screen.keypress({ name: 'space' });
      screen.keypress('enter');
      await expect(checkboxAnswer).resolves.toEqual(['pomme']);

      const editorAnswer = i18n.editor({ message: 'Notes?' });
      expect(screen.getScreen()).toContain(strings.editor.helpLaunch);
      screen.keypress('enter');
      screen.type('contents');
      screen.keypress('enter');
      await expect(editorAnswer).resolves.toBe('contents');
    },
  );

  it.each(locales)(
    '$name: renders its disabled-choice error',
    async ({ name, strings }) => {
      vi.stubEnv('LANG', name);
      const i18n = await import('../src/index.ts');

      const rawlistAnswer = i18n.rawlist({
        message: 'Pick?',
        choices: [
          { name: 'one', value: '1' },
          { name: 'two', value: '2', disabled: true },
        ],
      });
      screen.type('2');
      screen.keypress('enter');
      expect(screen.getScreen()).toContain(strings.rawlist.disabledError);
      screen.type('1');
      screen.keypress('enter');
      await expect(rawlistAnswer).resolves.toBe('1');

      const checkboxAnswer = i18n.checkbox({
        message: 'Fruits?',
        choices: [
          { name: 'pomme', value: 'pomme' },
          { name: 'poire', value: 'poire', disabled: true },
        ],
      });
      screen.keypress('2');
      expect(screen.getScreen()).toContain(strings.checkbox.disabledError);
      screen.keypress('enter');
      await expect(checkboxAnswer).resolves.toEqual([]);
    },
  );

  it.each(locales)(
    '$name: renders its required checkbox error',
    async ({ name, strings }) => {
      vi.stubEnv('LANG', name);
      const i18n = await import('../src/index.ts');

      const answer = i18n.checkbox({
        message: 'Fruits?',
        choices: ['pomme', 'poire'],
        required: true,
      });
      screen.keypress('enter');
      expect(screen.getScreen()).toContain(strings.checkbox.requiredError);
      screen.keypress('space');
      screen.keypress('enter');
      await expect(answer).resolves.toEqual(['pomme']);
    },
  );

  it('memoizes detection: an unchanged env reuses the cached locale', async () => {
    // With no locale env var, detection falls through to the Intl API: the
    // spy counts how many times it is consulted.
    const intl = vi.spyOn(Intl, 'DateTimeFormat');
    const i18n = await import('../src/index.ts');

    const first = i18n.input({ message: 'Name?' });
    screen.keypress('enter');
    await first;
    expect(intl).toHaveBeenCalledTimes(1);

    // Same env fingerprint: the cached locale is reused, so detection — and
    // its Intl lookup — does not run again.
    const passwordAnswer = i18n.password({ message: 'Password?' });
    screen.type('hunter2');
    screen.keypress('enter');
    await expect(passwordAnswer).resolves.toBe('hunter2');
    expect(intl).toHaveBeenCalledTimes(1);

    // Changing the env invalidates the memo and re-runs detection.
    vi.stubEnv('LANG', 'pt_BR.UTF-8');
    const masked = i18n.password({ message: 'Senha?' });
    expect(screen.getScreen()).toContain('[entrada mascarada]');
    screen.keypress('enter');
    await masked;
  });

  it('registerLocale invalidates the memo so the new locale is picked up', async () => {
    vi.stubEnv('LANG', 'fr_FR.UTF-8');
    const i18n = await import('../src/index.ts');
    const { locale } = await import('../src/locales/fr.ts');

    const before = i18n.password({ message: 'Mot de passe?' });
    expect(screen.getScreen()).toContain('[saisie masquée]');
    screen.keypress('enter');
    await before;

    // Same env fingerprint, but the French entry now points at a new locale:
    // the memo must be dropped for it to take effect.
    i18n.registerLocale(
      'fr',
      i18n.createLocalizedPrompts({
        ...locale,
        password: { maskedText: '[masqué]', helpToggle: 'voir le mot de passe' },
      }),
    );

    const after = i18n.password({ message: 'Mot de passe?' });
    expect(screen.getScreen()).toContain('[masqué]');
    expect(screen.getScreen()).toContain('voir le mot de passe');
    screen.keypress('enter');
    await after;
  });

  it('falls back to English when no env var is set and Intl throws', async () => {
    vi.spyOn(Intl, 'DateTimeFormat').mockImplementation(() => {
      throw new Error('Intl unavailable');
    });

    const i18n = await import('../src/index.ts');

    const answer = i18n.confirm({ message: 'Continue?' });
    expect(screen.getScreen()).toContain('(Y/n)');
    screen.keypress('enter');
    await expect(answer).resolves.toBe(true);
  });

  it('re-exports Separator from @inquirer/prompts', async () => {
    const { Separator } = await import('../src/index.ts');
    expect(new Separator('—').separator).toBe('—');
    expect(Separator.isSeparator(new Separator())).toBe(true);
  });
});
