import { vi, beforeEach } from 'vitest';
import type { Prompt } from '@inquirer/type';
import { Screen } from './screen.ts';
import { wrapPromptWith } from './wrap-prompt.ts';
import {
  closeOpenEditors,
  mockExternalEditor,
  mockPromptModule,
  mockPromptsBarrel,
} from './mock-module.ts';
import { installNodeModuleMocking } from './node-mock.ts';

// Global screen instance - exported for tests. Anchored on globalThis so
// every evaluation of this module shares one Screen: `vi.resetModules()` (in
// a test file that re-imports prompts under a stubbed environment) wipes the
// module registry, and without the anchor the re-evaluation would create a
// second Screen — prompts would render through the mock factories' instance
// while tests read another, leaving every assertion on stale output.
const globalStore = globalThis as typeof globalThis & {
  inquirerTestingScreen?: Screen;
};
globalStore.inquirerTestingScreen ??= new Screen();
const screenInstance: Screen = globalStore.inquirerTestingScreen;
export { screenInstance as screen };

// Reset before each test
beforeEach(() => {
  closeOpenEditors();
  screenInstance.clear();
});

/**
 * Wrap a prompt function to use the shared screen I/O.
 * Use this in your own `vi.mock()` calls to mock third-party prompts.
 *
 * @example
 * ```ts
 * import { wrapPrompt } from '@inquirer/testing/vitest';
 *
 * vi.mock('@my-company/custom-prompt', async (importOriginal) => {
 *   const actual = await importOriginal<typeof import('@my-company/custom-prompt')>();
 *   return { ...actual, default: wrapPrompt(actual.default) };
 * });
 * ```
 */
export function wrapPrompt<Value, Config>(
  prompt: Prompt<Value, Config> | { default: Prompt<Value, Config> },
): Prompt<Value, Config> {
  return wrapPromptWith(screenInstance, prompt);
}

// Mock individual prompt packages (covers `import input from '@inquirer/input'` style).
// All prompt packages are optional peer dependencies, so factories silently
// skip packages that aren't installed in the consumer's project.
vi.mock('@inquirer/input', async (importOriginal) =>
  mockPromptModule(screenInstance, importOriginal),
);

vi.mock('@inquirer/select', async (importOriginal) =>
  mockPromptModule(screenInstance, importOriginal),
);

vi.mock('@inquirer/confirm', async (importOriginal) =>
  mockPromptModule(screenInstance, importOriginal),
);

vi.mock('@inquirer/checkbox', async (importOriginal) =>
  mockPromptModule(screenInstance, importOriginal),
);

vi.mock('@inquirer/password', async (importOriginal) =>
  mockPromptModule(screenInstance, importOriginal),
);

vi.mock('@inquirer/expand', async (importOriginal) =>
  mockPromptModule(screenInstance, importOriginal),
);

vi.mock('@inquirer/rawlist', async (importOriginal) =>
  mockPromptModule(screenInstance, importOriginal),
);

vi.mock('@inquirer/number', async (importOriginal) =>
  mockPromptModule(screenInstance, importOriginal),
);

vi.mock('@inquirer/search', async (importOriginal) =>
  mockPromptModule(screenInstance, importOriginal),
);

vi.mock('@inquirer/editor', async (importOriginal) =>
  mockPromptModule(screenInstance, importOriginal),
);

// Mock @inquirer/prompts barrel re-exports (covers `import { input } from '@inquirer/prompts'` style).
// While Vitest's module interception often propagates through ESM re-exports, an explicit mock
// ensures consistent behavior across all environments and bundler configurations.
// Only prompt functions are wrapped; other exports (like Separator) are passed through.
vi.mock('@inquirer/prompts', async (importOriginal) =>
  mockPromptsBarrel(screenInstance, importOriginal),
);

// Mock the external editor to capture typed input instead of spawning a real editor.
// Buffers all screen.type() calls and submits on screen.keypress('enter'), matching
// the interaction pattern of other prompts (type → enter).
vi.mock('@inquirer/external-editor', async (importOriginal) => {
  try {
    await importOriginal();
  } catch {
    return {};
  }

  return mockExternalEditor({
    type: () => vi.spyOn(screenInstance, 'type'),
    keypress: () => vi.spyOn(screenInstance, 'keypress'),
  });
});

// Installed packages (`node_modules`) are imported by Node itself — Vitest
// externalizes them by default — so the `vi.mock()` registrations above never
// see the imports an installed package makes internally (the `inquirer`
// legacy package pulling `@inquirer/prompts`, `@inquirer/i18n`, the editor
// prompt pulling `@inquirer/external-editor`...). Redirect those packages at
// the Node module boundary so a consumer's CLI is covered out of the box.
installNodeModuleMocking({
  wrapPrompt: (prompt) => wrapPromptWith(screenInstance, prompt),
  externalEditor: () =>
    mockExternalEditor({
      type: () => vi.spyOn(screenInstance, 'type'),
      keypress: () => vi.spyOn(screenInstance, 'keypress'),
    }),
});

// Re-export Screen class and KeypressEvent type for advanced use cases
export { Screen, type KeypressEvent } from './screen.ts';
