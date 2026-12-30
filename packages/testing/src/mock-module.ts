import type { Prompt } from '@inquirer/type';
import type { Screen, KeypressEvent } from './screen.ts';
import { wrapPromptWith } from './wrap-prompt.ts';

/** The shape of a loaded prompt module at the mock boundary. */
type ActualModule = Record<string, unknown> & { default?: unknown };

/** The subset of a Jest/Vitest spy the editor mock needs, keyed by method. */
type EditorSpies = {
  type: () => {
    mockImplementation(fn: (text: string) => void): unknown;
    mockRestore(): void;
  };
  keypress: () => {
    mockImplementation(fn: (key: string | KeypressEvent) => void): unknown;
    mockRestore(): void;
  };
};

/**
 * Prompt names wrapped by the `@inquirer/prompts` barrel mock: the barrel
 * re-exports other members (like `Separator`) that must pass through
 * unmodified.
 */
export const mockedPromptNames: string[] = [
  'input',
  'select',
  'confirm',
  'checkbox',
  'password',
  'expand',
  'rawlist',
  'number',
  'search',
  'editor',
];

/**
 * One close function per mocked editor still waiting for its enter keypress:
 * it gives back the `screen.type()` and `screen.keypress()` the editor took.
 * Anchored on `globalThis` under a `Symbol.for()` key: `vi.resetModules()`
 * wipes the module registry, so a set held in the module would leave an editor
 * opened by a re-evaluated copy of this module unseen by the `beforeEach` of
 * the original one.
 */
const openEditorsKey = Symbol.for('@inquirer/testing/openEditors');
const globalStore = globalThis as typeof globalThis & {
  [key: symbol]: unknown;
};

function isCloseSet(value: unknown): value is Set<() => void> {
  return value instanceof Set;
}

const sharedEditors: unknown = globalStore[openEditorsKey];
const openEditors: Set<() => void> = isCloseSet(sharedEditors)
  ? sharedEditors
  : new Set<() => void>();
globalStore[openEditorsKey] = openEditors;

/**
 * Give `screen.type()` and `screen.keypress()` back to the prompts. A test
 * that ends before submitting a mocked editor (a failed assertion, or an
 * editor opened with `waitForUserInput: false` and left open) would
 * otherwise send the keys of the following tests to that editor, up to the
 * first enter. Called before each test by the Jest and Vitest adapters.
 */
export function closeOpenEditors(): void {
  for (const close of openEditors) {
    close();
  }
}

/**
 * Factory body for mocking the `@inquirer/external-editor` package: the
 * mocked `editAsync` captures typed input instead of spawning a real editor.
 * It buffers all `screen.type()` calls and submits on
 * `screen.keypress('enter')`, matching the interaction pattern of other
 * prompts (type → enter).
 */
export function mockExternalEditor(spies: EditorSpies): {
  editAsync: (initialText?: string) => Promise<string>;
} {
  return {
    editAsync: (initialText = '') => {
      // Saving without typing keeps the draft. The first type() replaces it,
      // even when the replacement is an empty string.
      let buffer: string | undefined;

      return new Promise<string>((resolve) => {
        const typeSpy = spies.type();
        typeSpy.mockImplementation((text: string) => {
          buffer = (buffer ?? '') + text;
        });

        const keypressSpy = spies.keypress();
        const close = () => {
          openEditors.delete(close);
          typeSpy.mockRestore();
          keypressSpy.mockRestore();
        };
        openEditors.add(close);

        keypressSpy.mockImplementation((key: string | KeypressEvent) => {
          const name = typeof key === 'string' ? key : key.name;
          if (name === 'enter' || name === 'return') {
            close();
            resolve(buffer ?? initialText);
          }
        });
      });
    },
  };
}

/**
 * Wrap an already-loaded prompt module: its default export is wrapped, the
 * rest passes through. Shared by the Jest and Vitest factories (Jest module
 * factories must stay synchronous, so the loaders stay at the call sites and
 * only the loaded module travels here).
 */
export function wrapActualPromptModule(
  screenInstance: Screen,
  actual: ActualModule,
): Record<string, unknown> {
  return {
    ...actual,
    default: wrapPromptWith(
      screenInstance,
      // The loaded module's default export is a prompt function by the
      // mock's contract; the loader itself is untyped at this boundary.
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion
      actual.default as Prompt<unknown, unknown>,
    ),
  };
}

/**
 * Wrap an already-loaded `@inquirer/prompts` barrel: module mocks of
 * individual packages don't propagate through barrel re-exports, so the
 * barrel gets its own mock. Only the prompt functions are wrapped; other
 * exports pass through.
 */
export function wrapActualPromptsBarrel(
  screenInstance: Screen,
  actual: Record<string, unknown>,
): Record<string, unknown> {
  const wrapped: Record<string, unknown> = { ...actual };
  for (const name of mockedPromptNames) {
    if (name in actual) {
      wrapped[name] = wrapPromptWith(
        screenInstance,
        // Each named export below is a prompt function by the mock's
        // contract; the barrel arrives untyped at this boundary.
        // oxlint-disable-next-line typescript/no-unsafe-type-assertion
        actual[name] as Prompt<unknown, unknown>,
      );
    }
  }
  return wrapped;
}

/**
 * Factory body for mocking one prompt package under Vitest, whose
 * `importOriginal` loader is async: load the actual module and wrap its
 * default export, or return an empty module when the package isn't
 * installed (all prompt packages are optional peer dependencies, so the
 * factories silently skip them).
 */
export async function mockPromptModule(
  screenInstance: Screen,
  loadActual: () => ActualModule | Promise<ActualModule>,
): Promise<Record<string, unknown>> {
  try {
    return wrapActualPromptModule(screenInstance, await loadActual());
  } catch {
    return {};
  }
}

/**
 * Factory body for mocking the `@inquirer/prompts` barrel under Vitest.
 */
export async function mockPromptsBarrel(
  screenInstance: Screen,
  loadActual: () => Record<string, unknown> | Promise<Record<string, unknown>>,
): Promise<Record<string, unknown>> {
  try {
    return wrapActualPromptsBarrel(screenInstance, await loadActual());
  } catch {
    return {};
  }
}
