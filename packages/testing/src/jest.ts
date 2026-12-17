/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-argument */
// Note: Jest's requireActual returns `any` by design, unlike Vitest's typed importOriginal

import type { Prompt } from '@inquirer/type';
import { Screen } from './screen.ts';
import { wrapPromptWith } from './wrap-prompt.ts';
import {
  mockExternalEditor,
  wrapActualPromptModule,
  wrapActualPromptsBarrel,
} from './mock-module.ts';

// Global screen instance - exported for tests
const screenInstance: Screen = new Screen();
export { screenInstance as screen };

// Reset before each test (Jest's beforeEach)
beforeEach(() => {
  screenInstance.clear();
});

/**
 * Wrap a prompt function to use the shared screen I/O.
 * Use this in your own `jest.mock()` calls to mock third-party prompts.
 *
 * @example
 * ```ts
 * jest.mock('@my-company/custom-prompt', () => {
 *   const { wrapPrompt } = jest.requireActual('@inquirer/testing/jest');
 *   const actual = jest.requireActual('@my-company/custom-prompt');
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
// All prompt packages are optional peer dependencies, and `jest.mock()` resolves the
// module name when it is called — before the factory runs, so a factory try/catch
// cannot help — which throws at import time when the consumer hasn't installed the
// package (including under Yarn PnP, where an unprovided peer is unresolvable).
// Instead, each mock is registered with the non-hoisted `jest.doMock()` only when
// `require.resolve` (the same resolver Jest uses) finds the package; packages the
// consumer doesn't have are left untouched. `__esModule` marks the mock as an ES
// module so its `default` export resolves under Jest's CJS interop; the factories
// stay synchronous — Jest doesn't await module factories.
const mockPackage = (name: string) => {
  try {
    const actual = jest.requireActual(name);
    return { __esModule: true, ...wrapActualPromptModule(screenInstance, actual) };
  } catch {
    return {};
  }
};

// Mock @inquirer/prompts barrel re-exports (covers `import { input } from '@inquirer/prompts'` style).
// Jest's module mock for individual packages doesn't propagate through barrel re-exports.
// Only prompt functions are wrapped; other exports (like Separator) are passed through.
const mockPromptsBarrel = () => {
  try {
    const actual = jest.requireActual('@inquirer/prompts');
    return wrapActualPromptsBarrel(screenInstance, actual);
  } catch {
    return {};
  }
};

// Mock the external editor to capture typed input instead of spawning a real editor.
// Buffers all screen.type() calls and submits on screen.keypress('enter'), matching
// the interaction pattern of other prompts (type → enter).
const mockEditor = () => {
  try {
    jest.requireActual('@inquirer/external-editor');
  } catch {
    return {};
  }

  return mockExternalEditor({
    type: () => jest.spyOn(screenInstance, 'type'),
    keypress: () => jest.spyOn(screenInstance, 'keypress'),
  });
};

const optionalMockFactories: [name: string, factory: () => Record<string, unknown>][] = [
  ['@inquirer/input', () => mockPackage('@inquirer/input')],
  ['@inquirer/select', () => mockPackage('@inquirer/select')],
  ['@inquirer/confirm', () => mockPackage('@inquirer/confirm')],
  ['@inquirer/checkbox', () => mockPackage('@inquirer/checkbox')],
  ['@inquirer/password', () => mockPackage('@inquirer/password')],
  ['@inquirer/expand', () => mockPackage('@inquirer/expand')],
  ['@inquirer/rawlist', () => mockPackage('@inquirer/rawlist')],
  ['@inquirer/number', () => mockPackage('@inquirer/number')],
  ['@inquirer/search', () => mockPackage('@inquirer/search')],
  ['@inquirer/editor', () => mockPackage('@inquirer/editor')],
  ['@inquirer/prompts', mockPromptsBarrel],
  ['@inquirer/external-editor', mockEditor],
];

for (const [name, factory] of optionalMockFactories) {
  try {
    require.resolve(name);
  } catch {
    // Optional peer not installed (or not accessible under PnP): skip its mock.
    continue;
  }
  jest.doMock(name, factory);
}

// Re-export Screen class and KeypressEvent type for advanced use cases
export { Screen, type KeypressEvent } from './screen.ts';
