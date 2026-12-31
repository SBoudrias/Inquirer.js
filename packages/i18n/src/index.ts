import * as en from './locales/en.ts';
import * as es from './locales/es.ts';
import * as fr from './locales/fr.ts';
import * as pt from './locales/pt.ts';
import * as zh from './locales/zh.ts';

import type { createLocalizedPrompts } from './create.ts';

export * from './create.ts';

type LocaleModule = ReturnType<typeof createLocalizedPrompts>;

// A Map, not a plain object: locale codes come from environment variables,
// so a value like `constructor` must not match an inherited Object property.
const localeMap = new Map<string, LocaleModule>([
  ['en', en],
  ['es', es],
  ['fr', fr],
  ['pt', pt],
  ['zh', zh],
]);

/**
 * Register a custom locale so it is automatically picked up by the
 * auto-detection logic in the root `@inquirer/i18n` import.
 *
 * Call this before any prompt is invoked. Use `createLocalizedPrompts`
 * to build the locale object.
 *
 * @example
 * ```ts
 * import { registerLocale, createLocalizedPrompts } from '@inquirer/i18n';
 *
 * registerLocale('de', createLocalizedPrompts({ confirm: { ... }, ... }));
 * ```
 */
export function registerLocale(code: string, locale: LocaleModule): void {
  // Store under the same normalized form detection looks up, so registering
  // `de-DE` or `DE` is found when the environment reports `de`.
  localeMap.set(normalize(code), locale);
  // Invalidate the memo so the next prompt call re-runs detection.
  cachedLocale = undefined;
}

function normalize(value: string): string {
  const [withoutEncoding = ''] = value.split('.');
  const [lang = ''] = withoutEncoding.split(/[_-]/);
  return lang.toLowerCase();
}

// An empty code (an unset or blank variable) never matches, even if a locale
// was registered under the empty string.
function isKnownLocale(lang: string): boolean {
  return lang !== '' && localeMap.has(lang);
}

function detectLocale(): string {
  const { LANGUAGE = '', LC_ALL, LC_MESSAGES, LANG } = process.env;
  const posixLocale = LC_ALL || LC_MESSAGES || LANG;
  if (posixLocale && ['c', 'posix'].includes(normalize(posixLocale))) return 'en';

  // 1. LANGUAGE (GNU/Linux colon-separated preference list)
  // 2–4. LC_ALL, LC_MESSAGES, LANG
  const envLocale = [...LANGUAGE.split(':'), LC_ALL ?? '', LC_MESSAGES ?? '', LANG ?? '']
    .map(normalize)
    .find(isKnownLocale);
  if (envLocale) return envLocale;

  // When a POSIX locale env var is explicitly set to an unsupported locale,
  // fall back to English directly instead of consulting Intl.DateTimeFormat()
  // (which bootstraps ICU and can take seconds on Windows Node 22).
  if (posixLocale) return 'en';

  // 5. Intl API (cross-platform / primary Windows path)
  try {
    const lang = normalize(Intl.DateTimeFormat().resolvedOptions().locale);
    if (isKnownLocale(lang)) return lang;
  } catch {
    // ignore
  }

  return 'en';
}

// Memoized on a fingerprint of the four env vars we consult.
// Cleared by `registerLocale()` so newly registered locales are picked up.
let cachedLocale: LocaleModule | undefined;
let cachedEnvKey: string | undefined;

function getLocale(): LocaleModule {
  const envKey = `${process.env['LANGUAGE'] ?? ''}|${process.env['LC_ALL'] ?? ''}|${process.env['LC_MESSAGES'] ?? ''}|${process.env['LANG'] ?? ''}`;
  if (cachedLocale && envKey === cachedEnvKey) return cachedLocale;
  cachedEnvKey = envKey;
  cachedLocale = localeMap.get(detectLocale()) ?? en;
  return cachedLocale;
}

export const confirm: typeof en.confirm = (config, context) =>
  getLocale().confirm(config, context);

export const select: typeof en.select = (config, context) =>
  getLocale().select(config, context);

export const checkbox: typeof en.checkbox = (config, context) =>
  getLocale().checkbox(config, context);

export const search: typeof en.search = (config, context) =>
  getLocale().search(config, context);

export const expand: typeof en.expand = (config, context) =>
  getLocale().expand(config, context);

export const editor: typeof en.editor = (config, context) =>
  getLocale().editor(config, context);

export const input: typeof en.input = (config, context) =>
  getLocale().input(config, context);

export const number: typeof en.number = (config, context) =>
  getLocale().number(config, context);

export const password: typeof en.password = (config, context) =>
  getLocale().password(config, context);

export const rawlist: typeof en.rawlist = (config, context) =>
  getLocale().rawlist(config, context);

export { Separator } from '@inquirer/prompts';
