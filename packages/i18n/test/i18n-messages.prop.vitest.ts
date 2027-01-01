/// <reference types="vite/client" />

import { setImmediate } from 'node:timers/promises';
import { stripVTControlCharacters } from 'node:util';
import { expect, vi } from 'vitest';
import { fc, test } from '@fast-check/vitest';
import { render } from '@inquirer/testing';
import * as plainPrompts from '@inquirer/prompts';
import { createLocalizedPrompts } from '../src/create.ts';
import * as envPrompts from '../src/index.ts';
import type { Locale } from '../src/types.ts';

// --- the catalogs ---------------------------------------------------------

// Every locale module that pins its strings. `en.ts` re-exports the plain
// prompts instead of a catalog, so it carries no `locale`.
const localeModules = import.meta.glob<{ locale?: Locale }>('../src/locales/*.ts', {
  eager: true,
});

type Catalog = { name: string; strings: Locale };

const catalogs: Array<Catalog> = Object.entries(localeModules)
  .map(([path, module]) => ({
    name: path.split('/').pop()!.replace('.ts', ''),
    strings: module.locale,
  }))
  .filter((catalog): catalog is Catalog => catalog.strings !== undefined);

// Every message a locale catalog carries, and how to read it off one. Written
// out so a key added to the `Locale` type has to be listed here as well.
const messageKeys: ReadonlyArray<
  readonly [string, (locale: Locale) => string | undefined]
> = [
  ['confirm.yesLabel', (locale) => locale.confirm.yesLabel],
  ['confirm.noLabel', (locale) => locale.confirm.noLabel],
  ['select.helpNavigate', (locale) => locale.select.helpNavigate],
  ['select.helpSelect', (locale) => locale.select.helpSelect],
  ['select.disabledError', (locale) => locale.select.disabledError],
  ['checkbox.helpNavigate', (locale) => locale.checkbox.helpNavigate],
  ['checkbox.helpSelect', (locale) => locale.checkbox.helpSelect],
  ['checkbox.helpSubmit', (locale) => locale.checkbox.helpSubmit],
  ['checkbox.helpAll', (locale) => locale.checkbox.helpAll],
  ['checkbox.helpInvert', (locale) => locale.checkbox.helpInvert],
  ['checkbox.disabledError', (locale) => locale.checkbox.disabledError],
  ['checkbox.requiredError', (locale) => locale.checkbox.requiredError],
  ['checkbox.validationError', (locale) => locale.checkbox.validationError],
  ['search.helpNavigate', (locale) => locale.search.helpNavigate],
  ['search.helpSelect', (locale) => locale.search.helpSelect],
  ['search.validationError', (locale) => locale.search.validationError],
  ['search.noResults', (locale) => locale.search.noResults],
  ['search.searchFailed', (locale) => locale.search.searchFailed],
  ['expand.emptyError', (locale) => locale.expand?.emptyError],
  ['expand.invalidChoice', (locale) => locale.expand?.invalidChoice?.('x')],
  ['rawlist.disabledError', (locale) => locale.rawlist.disabledError],
  ['rawlist.emptyError', (locale) => locale.rawlist.emptyError],
  ['rawlist.invalidChoice', (locale) => locale.rawlist.invalidChoice?.('x')],
  ['editor.helpLaunch', (locale) => locale.editor.helpLaunch],
  ['editor.validationError', (locale) => locale.editor.validationError],
  ['password.maskedText', (locale) => locale.password.maskedText],
  ['password.helpToggle', (locale) => locale.password.helpToggle],
  ['password.validationError', (locale) => locale.password.validationError],
  ['input.requiredError', (locale) => locale.input?.requiredError],
  ['input.validationError', (locale) => locale.input?.validationError],
  ['input.patternError', (locale) => locale.input?.patternError],
  ['number.validationError', (locale) => locale.number?.validationError],
  ['number.minError', (locale) => locale.number?.minError?.(5)],
  ['number.maxError', (locale) => locale.number?.maxError?.(5)],
  ['number.rangeError', (locale) => locale.number?.rangeError?.(5, 10)],
  ['number.stepError', (locale) => locale.number?.stepError?.(5)],
  ['number.stepError from min', (locale) => locale.number?.stepError?.(5, 3)],
];

const catalogArb = fc.constantFrom(...catalogs);

test.prop([catalogArb], { numRuns: 30 })(
  'every message key resolves to a non-empty message in every locale',
  (catalog) => {
    const missing = messageKeys
      .filter(([, read]) => (read(catalog.strings) ?? '').trim() === '')
      .map(([key]) => key);
    const invalidAnswer = catalog.strings.confirm
      .invalidAnswer(catalog.strings.confirm.yesLabel, catalog.strings.confirm.noLabel)
      .trim();

    expect(missing).toEqual([]);
    expect(invalidAnswer, `${catalog.name} confirm.invalidAnswer`).not.toBe('');
  },
);

// --- what a prompt shows for its strings ----------------------------------

type PromptSet = Pick<
  typeof envPrompts,
  | 'confirm'
  | 'select'
  | 'checkbox'
  | 'search'
  | 'expand'
  | 'rawlist'
  | 'editor'
  | 'password'
  | 'input'
  | 'number'
>;

type Opened = {
  answer: Promise<unknown>;
  events: { keypress: (key: string) => void; type: (text: string) => void };
  getScreen: () => string;
  nextRender: () => Promise<void>;
};

// The screen as it stands, and the line a keypress added to it.
type Shown = { idle: string; screen: string };

// Render a prompt, let the run drive it to the state where its strings appear,
// then close it and report the screen. Closing matters: the repo's setup
// asserts that no prompt stays open at the end of a test.
async function show(
  open: (signal: AbortSignal) => Promise<Opened>,
  drive: (opened: Opened) => Promise<void> | void = () => {},
): Promise<Shown> {
  const signal = new AbortController();
  const opened = await open(signal.signal);
  const idle = opened.getScreen();
  await drive(opened);
  const screen = opened.getScreen();
  signal.abort();
  await opened.answer.catch(() => {});
  return { idle, screen };
}

// The text of a line, from its first letter or digit: the cursor glyph and the
// choice icon before it are redrawn as the cursor moves over a choice.
function textOf(line: string): string {
  return line.replace(/^[^\p{L}\p{N}]+/u, '');
}

// What a keypress added to the screen: the lines that carry text the idle
// screen did not. Search also rewrites its term on the status line, so it can
// be more than one.
function addedLines({ idle, screen }: Shown): string {
  const known = new Set(idle.split('\n').map(textOf));
  return screen
    .split('\n')
    .filter((line) => !known.has(textOf(line)))
    .join('\n');
}

// Submit the answer and wait for the prompt to show its verdict.
async function submit({ events, nextRender }: Pick<Opened, 'events' | 'nextRender'>) {
  events.keypress('enter');
  await nextRender();
}

const disabledChoices = [
  { name: 'one', value: '1' },
  { name: 'two', value: '2', disabled: true },
];

const expandChoices = [
  { key: 'y', name: 'Overwrite', value: 'overwrite' },
  { key: 'n', name: 'Skip', value: 'skip' },
] as const;

// What a search source may reject with that carries no message to show.
const notAnError: unknown = 'not an Error';

// One entry per prompt that renders locale strings: render it and report the
// screen where those strings appear.
const scripts = {
  confirm: (prompts: PromptSet) =>
    show(
      (signal) => render(prompts.confirm, { message: 'Question?' }, { signal }),
      async ({ answer, events }) => {
        // The answer line carries the whole yes label.
        events.keypress('enter');
        await answer;
        await setImmediate();
      },
    ),

  select: (prompts: PromptSet) =>
    show((signal) =>
      render(
        prompts.select,
        { message: 'Pick?', choices: [{ value: 'a' }, { value: 'b' }] },
        { signal },
      ),
    ),

  selectDisabled: (prompts: PromptSet) =>
    show(
      (signal) =>
        render(
          prompts.select,
          { message: 'Pick?', choices: disabledChoices },
          { signal },
        ),
      async ({ events }) => {
        // The arrow lands on the disabled second choice, enter submits it.
        events.keypress('down');
        events.keypress('enter');
        await setImmediate();
      },
    ),

  checkbox: (prompts: PromptSet) =>
    show((signal) =>
      render(
        prompts.checkbox,
        { message: 'Fruits?', choices: [{ name: 'apple', value: 'apple' }] },
        { signal },
      ),
    ),

  checkboxDisabled: (prompts: PromptSet) =>
    show(
      (signal) =>
        render(
          prompts.checkbox,
          { message: 'Fruits?', choices: disabledChoices },
          { signal },
        ),
      async ({ events }) => {
        // The digit lands on the disabled second choice.
        events.keypress('2');
        await setImmediate();
      },
    ),

  checkboxRequired: (prompts: PromptSet) =>
    show(
      (signal) =>
        render(
          prompts.checkbox,
          {
            message: 'Fruits?',
            choices: [{ name: 'apple', value: 'apple' }],
            required: true,
          },
          { signal },
        ),
      async ({ events, nextRender }) => {
        // Submitting with nothing selected.
        events.keypress('enter');
        await nextRender();
      },
    ),

  search: (prompts: PromptSet) =>
    show(
      (signal) =>
        render(
          prompts.search,
          { message: 'Find?', source: () => Promise.resolve([{ value: 'alpha' }]) },
          { signal },
        ),
      async ({ nextRender }) => {
        await nextRender();
      },
    ),

  rawlistDisabled: (prompts: PromptSet) =>
    show(
      (signal) =>
        render(
          prompts.rawlist,
          { message: 'Action?', choices: disabledChoices },
          { signal },
        ),
      async ({ events }) => {
        // Typing the number of the disabled choice and entering it.
        events.type('2');
        events.keypress('enter');
        await setImmediate();
      },
    ),

  rawlistEmpty: (prompts: PromptSet) =>
    show(
      (signal) =>
        render(
          prompts.rawlist,
          { message: 'Action?', choices: disabledChoices },
          { signal },
        ),
      async ({ events }) => {
        // Submitting the empty line.
        events.keypress('enter');
        await setImmediate();
      },
    ),

  rawlistInvalid: (prompts: PromptSet) =>
    show(
      (signal) =>
        render(
          prompts.rawlist,
          { message: 'Action?', choices: disabledChoices },
          { signal },
        ),
      async ({ events }) => {
        // A key no choice has.
        events.type('9');
        events.keypress('enter');
        await setImmediate();
      },
    ),

  expandEmpty: (prompts: PromptSet) =>
    show(
      (signal) =>
        render(
          prompts.expand,
          { message: 'Overwrite?', choices: expandChoices, expanded: true },
          { signal },
        ),
      async ({ events }) => {
        // The empty line with no default, the list open so `h` doesn't apply.
        events.keypress('enter');
        await setImmediate();
      },
    ),

  expandInvalid: (prompts: PromptSet) =>
    show(
      (signal) =>
        render(
          prompts.expand,
          { message: 'Overwrite?', choices: expandChoices },
          { signal },
        ),
      async ({ events }) => {
        // A key no choice has.
        events.type('q');
        events.keypress('enter');
        await setImmediate();
      },
    ),

  searchNoResults: (prompts: PromptSet) =>
    show(
      (signal) =>
        render(
          prompts.search,
          { message: 'Find?', source: () => Promise.resolve([]) },
          { signal },
        ),
      async ({ events, nextRender }) => {
        // An empty result only reads as "no results" for a typed term.
        events.type('x');
        await nextRender();
      },
    ),

  searchFailed: (prompts: PromptSet) =>
    show(
      (signal) =>
        render(
          prompts.search,
          {
            message: 'Find?',
            // A failure without a message of its own: not an Error.
            source: () => {
              throw notAnError;
            },
          },
          { signal },
        ),
      async ({ events, nextRender }) => {
        events.type('x');
        await nextRender();
      },
    ),

  editor: (prompts: PromptSet) =>
    show((signal) => render(prompts.editor, { message: 'Notes?' }, { signal })),

  password: (prompts: PromptSet) =>
    show((signal) => render(prompts.password, { message: 'Secret?' }, { signal })),

  // The validation failures below submit an answer that `validate` rejects
  // with `false`, so the prompt falls back to its own message.
  checkboxInvalid: (prompts: PromptSet) =>
    show(
      (signal) =>
        render(
          prompts.checkbox,
          {
            message: 'Fruits?',
            choices: [{ name: 'apple', value: 'apple' }],
            validate: () => false,
          },
          { signal },
        ),
      submit,
    ),

  searchInvalid: (prompts: PromptSet) =>
    show(
      (signal) =>
        render(
          prompts.search,
          {
            message: 'Find?',
            source: () => Promise.resolve([{ value: 'alpha' }]),
            validate: () => false,
          },
          { signal },
        ),
      async ({ events, nextRender }) => {
        await nextRender();
        // The first rejection turns the choice's name into the term; the
        // second one, on a term that matches it, shows the error.
        await submit({ events, nextRender });
        await submit({ events, nextRender });
      },
    ),

  passwordInvalid: (prompts: PromptSet) =>
    show(
      (signal) =>
        render(
          prompts.password,
          { message: 'Secret?', validate: () => false },
          { signal },
        ),
      submit,
    ),

  inputRequired: (prompts: PromptSet) =>
    show(
      (signal) => render(prompts.input, { message: 'Name?', required: true }, { signal }),
      submit,
    ),

  inputInvalid: (prompts: PromptSet) =>
    show(
      (signal) =>
        render(prompts.input, { message: 'Name?', validate: () => false }, { signal }),
      submit,
    ),

  numberInvalid: (prompts: PromptSet) =>
    show(
      (signal) => render(prompts.number, { message: 'Age?', required: true }, { signal }),
      submit,
    ),

  // The answers below break a rule of the prompt's own config, so the
  // prompt shows its built-in message for that rule.
  inputPattern: (prompts: PromptSet) =>
    show(
      (signal) =>
        render(prompts.input, { message: 'Code?', pattern: /^\d+$/ }, { signal }),
      async ({ events, nextRender }) => {
        events.type('abc');
        await submit({ events, nextRender });
      },
    ),

  numberMin: (prompts: PromptSet) => showNumberOff(prompts, { min: 5 }, '4'),
  numberMax: (prompts: PromptSet) => showNumberOff(prompts, { max: 5 }, '6'),
  numberRange: (prompts: PromptSet) => showNumberOff(prompts, { min: 5, max: 10 }, '11'),
  numberStep: (prompts: PromptSet) => showNumberOff(prompts, { step: 5 }, '7'),
  numberStepFromMin: (prompts: PromptSet) =>
    showNumberOff(prompts, { step: 5, min: 3 }, '7'),
};

// Submit a number that breaks one of its prompt's bounds.
function showNumberOff(
  prompts: PromptSet,
  bounds: { min?: number; max?: number; step?: number },
  typed: string,
) {
  return show(
    (signal) => render(prompts.number, { message: 'Age?', ...bounds }, { signal }),
    async ({ events, nextRender }) => {
      events.type(typed);
      await submit({ events, nextRender });
    },
  );
}

type ScriptName = keyof typeof scripts;

// The prompt names, read off the table itself so a new script is generated too.
function isScriptName(value: string): value is ScriptName {
  return value in scripts;
}
const scriptNames = Object.keys(scripts).filter(isScriptName);
const scriptArb = fc.constantFrom<ScriptName>(...scriptNames);

function showScreenOf(prompts: PromptSet, script: ScriptName): Promise<Shown> {
  return scripts[script](prompts);
}

// The prompts of a locale, pinned so no environment can move them: its own
// catalog, or the plain prompts for English.
function pinnedPrompts(name: string): PromptSet {
  if (name === 'en') return plainPrompts;
  const catalog = catalogs.find((candidate) => candidate.name === name)!;
  return createLocalizedPrompts(catalog.strings);
}

// The root entry's prompts, which pick a locale from the environment.
const detectedPrompts: PromptSet = envPrompts;

// --- the locale tag says which catalog the user reads ---------------------

const envVars = ['LANGUAGE', 'LC_ALL', 'LC_MESSAGES', 'LANG'] as const;

// Run with only `LANG` (and GNU `LANGUAGE`, when given) set, restoring the
// machine's environment afterwards — detection consults these four variables.
async function withLocaleEnv<T>(
  lang: string,
  language: string | undefined,
  run: () => Promise<T>,
): Promise<T> {
  for (const key of envVars) vi.stubEnv(key, undefined);
  vi.stubEnv('LANG', lang);
  if (language !== undefined) vi.stubEnv('LANGUAGE', language);

  try {
    return await run();
  } finally {
    vi.unstubAllEnvs();
  }
}

// What a POSIX locale tag asks for: its language, lowercased, out of
// `<language>_<territory>.<codeset>`. `C` and `POSIX` are the portable locale,
// which reads English.
function languageOf(tag: string): string {
  const [withoutCodeset = ''] = tag.split('.');
  const [language = ''] = withoutCodeset.split(/[_-]/u);
  return language.toLowerCase();
}

// The locale a tag selects: a GNU `LANGUAGE` preference wins, then the tag's
// own language, and anything no catalog covers — C and POSIX included — is
// English.
function localeFor(tag: string, language: string | undefined): string {
  const asked = languageOf(tag);
  if (asked === 'c' || asked === 'posix') return 'en';
  const preferred = language === undefined ? undefined : languageOf(language);
  if (preferred !== undefined && catalogs.some(({ name }) => name === preferred)) {
    return preferred;
  }
  return catalogs.some(({ name }) => name === asked) ? asked : 'en';
}

// --- generators -----------------------------------------------------------

const supported = catalogs.map(({ name }) => name);
const languages = [...supported, 'C', 'POSIX', 'de'];
const territories = ['FR', 'CN', 'BR', 'MX'];
const codesets = ['.UTF-8', '.utf8', ''];

const tagArb = fc
  .tuple(
    fc.constantFrom(...languages),
    fc.boolean(),
    fc.option(fc.constantFrom(...territories), { nil: undefined }),
    fc.constantFrom(...codesets),
  )
  .map(([language, upper, territory, codeset]) => {
    const name = upper ? language.toUpperCase() : language.toLowerCase();
    return `${name}${territory === undefined ? '' : `_${territory}`}${codeset}`;
  });

test.prop([tagArb, scriptArb], { numRuns: 30 })(
  'a locale tag renders like the catalog it names, and C or POSIX like English',
  async (tag, script) => {
    // The prompts of the locale the tag asks for, pinned to that catalog: the
    // oracle the environment-driven prompts are compared against.
    const expected = await showScreenOf(pinnedPrompts(localeFor(tag, undefined)), script);
    const actual = await withLocaleEnv(tag, undefined, () =>
      showScreenOf(detectedPrompts, script),
    );

    expect(actual.screen).toBe(expected.screen);
    expect(actual.screen.trim()).not.toBe('');
  },
);

// A C or POSIX tag says the user reads the portable locale — English — whatever
// the GNU `LANGUAGE` list would otherwise prefer.
test.prop(
  [fc.constantFrom('C', 'c', 'POSIX', 'posix', 'C.UTF-8', 'POSIX.UTF-8'), scriptArb],
  { numRuns: 20 },
)(
  'a C or POSIX locale renders English even when LANGUAGE asks for another locale',
  async (tag, script) => {
    const english = await showScreenOf(plainPrompts, script);
    const actual = await withLocaleEnv(tag, supported[0], () =>
      showScreenOf(detectedPrompts, script),
    );

    expect(actual.screen).toBe(english.screen);
  },
);

// --- a translated message, not just a filled one ---------------------------

// The errors a locale may leave out, and the script that shows each.
const optionalErrors = [
  {
    key: 'checkbox.disabledError',
    read: (locale: Locale) => locale.checkbox.disabledError,
    script: 'checkboxDisabled',
  },
  {
    key: 'checkbox.requiredError',
    read: (locale: Locale) => locale.checkbox.requiredError,
    script: 'checkboxRequired',
  },
  {
    key: 'checkbox.validationError',
    read: (locale: Locale) => locale.checkbox.validationError,
    script: 'checkboxInvalid',
  },
  {
    key: 'search.validationError',
    read: (locale: Locale) => locale.search.validationError,
    script: 'searchInvalid',
  },
  {
    key: 'password.validationError',
    read: (locale: Locale) => locale.password.validationError,
    script: 'passwordInvalid',
  },
  {
    key: 'input.requiredError',
    read: (locale: Locale) => locale.input?.requiredError,
    script: 'inputRequired',
  },
  {
    key: 'input.validationError',
    read: (locale: Locale) => locale.input?.validationError,
    script: 'inputInvalid',
  },
  {
    key: 'number.validationError',
    read: (locale: Locale) => locale.number?.validationError,
    script: 'numberInvalid',
  },
  {
    key: 'select.disabledError',
    read: (locale: Locale) => locale.select.disabledError,
    script: 'selectDisabled',
  },
  {
    key: 'input.patternError',
    read: (locale: Locale) => locale.input?.patternError,
    script: 'inputPattern',
  },
  // The number bounds below match the ones their scripts set.
  {
    key: 'number.minError',
    read: (locale: Locale) => locale.number?.minError?.(5),
    script: 'numberMin',
  },
  {
    key: 'number.maxError',
    read: (locale: Locale) => locale.number?.maxError?.(5),
    script: 'numberMax',
  },
  {
    key: 'number.rangeError',
    read: (locale: Locale) => locale.number?.rangeError?.(5, 10),
    script: 'numberRange',
  },
  {
    key: 'number.stepError',
    read: (locale: Locale) => locale.number?.stepError?.(5),
    script: 'numberStep',
  },
  {
    key: 'number.stepError from min',
    read: (locale: Locale) => locale.number?.stepError?.(5, 3),
    script: 'numberStepFromMin',
  },
] as const;

test.prop([catalogArb, fc.constantFrom(...optionalErrors)], { numRuns: 60 })(
  'a localized prompt shows its own errors, translated',
  async (catalog, { key, read, script }) => {
    const message = read(catalog.strings);
    expect(message, `${catalog.name} has no ${key}`).toBeTypeOf('string');
    expect(message?.trim(), `${catalog.name} ${key}`).not.toBe('');

    // The English prompt's error, read off the prompt itself rather than
    // spelled out here.
    const english = addedLines(await showScreenOf(plainPrompts, script));
    const localized = addedLines(
      await showScreenOf(createLocalizedPrompts(catalog.strings), script),
    );

    expect(localized).toContain(message);
    expect(localized).not.toBe(english);
  },
);

// The expand, rawlist and search messages a locale may leave out, how to read
// each off a catalog, and the script that shows it.
const promptMessages = [
  {
    key: 'expand.emptyError',
    read: (locale: Locale) => locale.expand?.emptyError,
    script: 'expandEmpty',
  },
  {
    key: 'expand.invalidChoice',
    read: (locale: Locale) => locale.expand?.invalidChoice?.('q'),
    script: 'expandInvalid',
  },
  {
    key: 'rawlist.emptyError',
    read: (locale: Locale) => locale.rawlist.emptyError,
    script: 'rawlistEmpty',
  },
  {
    key: 'rawlist.invalidChoice',
    read: (locale: Locale) => locale.rawlist.invalidChoice?.('9'),
    script: 'rawlistInvalid',
  },
  {
    key: 'search.noResults',
    read: (locale: Locale) => locale.search.noResults,
    script: 'searchNoResults',
  },
  {
    key: 'search.searchFailed',
    read: (locale: Locale) => locale.search.searchFailed,
    script: 'searchFailed',
  },
] as const;

test.prop([catalogArb, fc.constantFrom(...promptMessages)], { numRuns: 40 })(
  'a localized expand, rawlist or search shows its own messages, translated',
  async (catalog, { key, read, script }) => {
    const message = read(catalog.strings);
    expect(message, `${catalog.name} has no ${key}`).toBeTypeOf('string');

    // The typed key is styled on screen, so the check reads the visible text.
    const localized = stripVTControlCharacters(
      (await showScreenOf(createLocalizedPrompts(catalog.strings), script)).screen,
    );
    const english = stripVTControlCharacters(
      (await showScreenOf(plainPrompts, script)).screen,
    );

    expect(localized).toContain(message);
    expect(english).not.toContain(message);
  },
);
