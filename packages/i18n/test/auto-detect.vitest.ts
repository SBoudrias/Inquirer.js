import { screen } from '@inquirer/testing/vitest';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

// Locale imports are all dynamic (inside test bodies, after vi.resetModules())
// so the static `screen` import above is always resolved first.

const envVars = ['LANGUAGE', 'LC_ALL', 'LC_MESSAGES', 'LANG'] as const;

function clearLocaleEnv() {
  for (const key of envVars) {
    vi.stubEnv(key, undefined);
  }
}

describe('auto locale detection', () => {
  beforeEach(() => {
    clearLocaleEnv();
    vi.resetModules();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it('returns French prompts when LANG=fr_FR.UTF-8', async () => {
    vi.stubEnv('LANG', 'fr_FR.UTF-8');
    const { confirm } = await import('../src/index.ts');

    const answer = confirm({ message: 'Question?' });
    expect(screen.getScreen()).toMatchInlineSnapshot(`"? Question? (O/n)"`);
    screen.keypress('enter');
    await answer;
    expect(screen.getScreen()).toMatchInlineSnapshot(`"✔ Question? Oui"`);
  });

  it('returns Chinese prompts when LANG=zh_CN.UTF-8', async () => {
    vi.stubEnv('LANG', 'zh_CN.UTF-8');
    const { confirm } = await import('../src/index.ts');

    const answer = confirm({ message: '继续?' });
    expect(screen.getScreen()).toMatchInlineSnapshot(`"? 继续? (是/否)"`);
    screen.keypress('enter');
    await answer;
    expect(screen.getScreen()).toMatchInlineSnapshot(`"✔ 继续? 是"`);
  });

  it('returns Portuguese prompts when LANG=pt_BR', async () => {
    vi.stubEnv('LANG', 'pt_BR');
    const { confirm } = await import('../src/index.ts');

    const answer = confirm({ message: 'Continuar?' });
    expect(screen.getScreen()).toMatchInlineSnapshot(`"? Continuar? (S/n)"`);
    screen.keypress('enter');
    await answer;
    expect(screen.getScreen()).toMatchInlineSnapshot(`"✔ Continuar? Sim"`);
  });

  it('returns Spanish prompts when LANG=es_MX.UTF-8', async () => {
    vi.stubEnv('LANG', 'es_MX.UTF-8');
    const { confirm } = await import('../src/index.ts');

    const answer = confirm({ message: '¿Continuar?' });
    expect(screen.getScreen()).toMatchInlineSnapshot(`"? ¿Continuar? (S/n)"`);
    screen.keypress('enter');
    await answer;
    expect(screen.getScreen()).toMatchInlineSnapshot(`"✔ ¿Continuar? Sí"`);
  });

  it('LANGUAGE colon-list: skips unsupported and picks first supported', async () => {
    vi.stubEnv('LANGUAGE', 'de_DE:zh_TW:en_US');
    const { confirm } = await import('../src/index.ts');

    const answer = confirm({ message: '继续?' });
    expect(screen.getScreen()).toMatchInlineSnapshot(`"? 继续? (是/否)"`);
    screen.keypress('enter');
    await answer;
  });

  it('LANGUAGE list: skips Object property names and picks first supported', async () => {
    vi.stubEnv('LANGUAGE', 'constructor:fr_FR');
    const { confirm } = await import('../src/index.ts');

    const answer = confirm({ message: 'Continue?' });
    expect(screen.getScreen()).toMatchInlineSnapshot(`"? Continue? (O/n)"`);
    screen.keypress('enter');
    await answer;
    expect(screen.getScreen()).toMatchInlineSnapshot(`"✔ Continue? Oui"`);
  });

  it('registerLocale: region and case in the code are normalized', async () => {
    vi.stubEnv('LANG', 'de_DE.UTF-8');
    const { registerLocale, confirm } = await import('../src/index.ts');
    const fr = await import('../src/locales/fr.ts');

    registerLocale('DE-DE', fr);

    const answer = confirm({ message: 'Continue?' });
    expect(screen.getScreen()).toMatchInlineSnapshot(`"? Continue? (O/n)"`);
    screen.keypress('enter');
    await answer;
    expect(screen.getScreen()).toMatchInlineSnapshot(`"✔ Continue? Oui"`);
  });

  it('LC_ALL overrides LANG', async () => {
    vi.stubEnv('LANG', 'en_US.UTF-8');
    vi.stubEnv('LC_ALL', 'fr_FR.UTF-8');
    const { confirm } = await import('../src/index.ts');

    const answer = confirm({ message: 'Question?' });
    expect(screen.getScreen()).toMatchInlineSnapshot(`"? Question? (O/n)"`);
    screen.keypress('enter');
    await answer;
  });

  it('LC_ALL=C forces English over LANG and LANGUAGE', async () => {
    process.env['LANGUAGE'] = 'fr';
    process.env['LANG'] = 'fr_FR.UTF-8';
    process.env['LC_ALL'] = 'C.UTF-8';
    const { confirm } = await import('../src/index.ts');

    const answer = confirm({ message: 'Continue?' });
    expect(screen.getScreen()).toMatchInlineSnapshot(`"? Continue? (Y/n)"`);
    screen.keypress('enter');
    await answer;
  });

  it('falls back to English for unsupported locale without calling Intl.DateTimeFormat', async () => {
    vi.stubEnv('LANG', 'de_DE.UTF-8');
    const intlSpy = vi.spyOn(Intl, 'DateTimeFormat');
    const { confirm } = await import('../src/index.ts');

    const answer = confirm({ message: 'Continue?' });
    expect(screen.getScreen()).toMatchInlineSnapshot(`"? Continue? (Y/n)"`);
    screen.keypress('enter');
    await answer;
    expect(intlSpy).not.toHaveBeenCalled();
    vi.restoreAllMocks();
  });

  it('falls back to English when Intl returns unsupported locale', async () => {
    /* oxlint-disable typescript/no-unsafe-type-assertion, typescript/no-unnecessary-type-assertion */
    vi.spyOn(Intl, 'DateTimeFormat').mockImplementation((() => ({
      resolvedOptions: () => ({ locale: 'de-DE' }) as Intl.ResolvedDateTimeFormatOptions,
    })) as typeof Intl.DateTimeFormat);
    /* oxlint-enable typescript/no-unsafe-type-assertion, typescript/no-unnecessary-type-assertion */
    const { confirm } = await import('../src/index.ts');

    const answer = confirm({ message: 'Continue?' });
    expect(screen.getScreen()).toMatchInlineSnapshot(`"? Continue? (Y/n)"`);
    screen.keypress('enter');
    await answer;
    vi.restoreAllMocks();
  });

  it('uses Intl API when no env vars are set', async () => {
    /* oxlint-disable typescript/no-unsafe-type-assertion, typescript/no-unnecessary-type-assertion */
    vi.spyOn(Intl, 'DateTimeFormat').mockImplementation((() => ({
      resolvedOptions: () => ({ locale: 'fr-FR' }) as Intl.ResolvedDateTimeFormatOptions,
    })) as typeof Intl.DateTimeFormat);
    /* oxlint-enable typescript/no-unsafe-type-assertion, typescript/no-unnecessary-type-assertion */
    const { confirm } = await import('../src/index.ts');

    const answer = confirm({ message: 'Question?' });
    expect(screen.getScreen()).toMatchInlineSnapshot(`"? Question? (O/n)"`);
    screen.keypress('enter');
    await answer;
    vi.restoreAllMocks();
  });

  it('registerLocale: custom locale is auto-detected when LANG matches', async () => {
    vi.stubEnv('LANG', 'de');
    const { registerLocale, createLocalizedPrompts, confirm } =
      await import('../src/index.ts');

    registerLocale(
      'de',
      createLocalizedPrompts({
        confirm: {
          yesLabel: 'Ja',
          noLabel: 'Nein',
          invalidAnswer: (ja, nein) => `Die Antwort muss "${ja}" oder "${nein}" sein`,
        },
        select: { helpNavigate: 'navigieren', helpSelect: 'wählen' },
        checkbox: {
          helpNavigate: 'navigieren',
          helpSelect: 'wählen',
          helpSubmit: 'senden',
          helpAll: 'alle',
          helpInvert: 'invertieren',
        },
        search: { helpNavigate: 'navigieren', helpSelect: 'wählen' },
        rawlist: {
          disabledError: 'Diese Option ist deaktiviert und kann nicht ausgewählt werden.',
        },
        editor: {
          helpLaunch: 'Editor öffnen',
          validationError: 'Ein gültiger Wert muss angegeben werden',
        },
        password: {
          maskedText: '[Eingabe verborgen]',
          helpToggle: 'Sichtbarkeit umschalten',
        },
      }),
    );

    const answer = confirm({ message: 'Fortfahren?' });
    expect(screen.getScreen()).toMatchInlineSnapshot(`"? Fortfahren? (J/n)"`);
    screen.keypress('enter');
    await answer;
    expect(screen.getScreen()).toMatchInlineSnapshot(`"✔ Fortfahren? Ja"`);
  });
});
