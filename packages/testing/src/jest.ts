/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-return, @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-member-access */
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
// All prompt packages are optional peer dependencies, so factories silently skip
// packages that aren't installed in the consumer's project. `__esModule` marks the
// mock as an ES module so its `default` export resolves under Jest's CJS interop;
// the factories stay synchronous — Jest doesn't await module factories.
const mockPackage = (name: string) => {
  try {
    const actual = jest.requireActual(name);
    return { __esModule: true, ...wrapActualPromptModule(screenInstance, actual) };
  } catch {
    return {};
  }
};

jest.mock('@inquirer/input', () => mockPackage('@inquirer/input'));
jest.mock('@inquirer/select', () => mockPackage('@inquirer/select'));
jest.mock('@inquirer/confirm', () => mockPackage('@inquirer/confirm'));
jest.mock('@inquirer/checkbox', () => mockPackage('@inquirer/checkbox'));
jest.mock('@inquirer/password', () => mockPackage('@inquirer/password'));
jest.mock('@inquirer/expand', () => mockPackage('@inquirer/expand'));
jest.mock('@inquirer/rawlist', () => mockPackage('@inquirer/rawlist'));
jest.mock('@inquirer/number', () => mockPackage('@inquirer/number'));
jest.mock('@inquirer/search', () => mockPackage('@inquirer/search'));
jest.mock('@inquirer/editor', () => mockPackage('@inquirer/editor'));

// Mock @inquirer/prompts barrel re-exports (covers `import { input } from '@inquirer/prompts'` style).
// Jest's module mock for individual packages doesn't propagate through barrel re-exports.
// Only prompt functions are wrapped; other exports (like Separator) are passed through.
jest.mock('@inquirer/prompts', () => {
  try {
    const actual = jest.requireActual('@inquirer/prompts');
    return wrapActualPromptsBarrel(screenInstance, actual);
  } catch {
    return {};
  }
});

// Mock the external editor to capture typed input instead of spawning a real editor.
// Buffers all screen.type() calls and submits on screen.keypress('enter'), matching
// the interaction pattern of other prompts (type → enter).
jest.mock('@inquirer/external-editor', () => {
  try {
    jest.requireActual('@inquirer/external-editor');
  } catch {
    return {};
  }

  return mockExternalEditor({
    type: () => jest.spyOn(screenInstance, 'type'),
    keypress: () => jest.spyOn(screenInstance, 'keypress'),
  });
});

// Re-export Screen class and KeypressEvent type for advanced use cases
export { Screen, type KeypressEvent } from './screen.ts';
