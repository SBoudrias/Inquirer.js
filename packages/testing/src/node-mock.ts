import { registerHooks } from 'node:module';
import type { Prompt } from '@inquirer/type';
import { mockedPromptNames } from './mock-module.ts';

/**
 * Module-level interception for the prompt packages as they are installed in
 * `node_modules`.
 *
 * Vitest externalizes `node_modules` by default: an installed package is
 * imported by Node itself, so the `vi.mock()` registrations of the adapter
 * never see the imports an installed package makes internally (the `inquirer`
 * legacy package pulling `@inquirer/prompts`, `@inquirer/i18n`, the editor
 * prompt pulling `@inquirer/external-editor`, ...). The prompt then renders on
 * the real terminal and the test hangs.
 *
 * The adapter runs before the test imports its CLI, so it registers Node
 * module hooks redirecting the resolution of those packages — whoever imports
 * them — to a virtual module wrapping the real prompt functions with the
 * shared screen I/O. Both ESM `import` and CommonJS `require` (which resolves
 * an ESM-only package through the same hooks) are covered.
 */

/** `globalThis` key the adapter publishes its wrapping helpers under. */
const harnessKey = '@inquirer/testing/harness';

/**
 * Directory the virtual modules live under, as a `file:` URL. They have no
 * file on disk: the `load` hook generates their source. The URL must be a
 * `file:` one — CommonJS `require()` resolves an ESM-only package as a path,
 * and would mangle any other scheme.
 */
const virtualDirectory = new URL('./mock/', import.meta.url).href;

/** Prompt packages exposing a default-exported prompt. */
const promptPackages = mockedPromptNames.map((name) => `@inquirer/${name}`);

/** The barrel re-exporting the prompt packages as named exports. */
const barrelPackage = '@inquirer/prompts';

/** The external editor the editor prompt spawns. */
const externalEditorPackage = '@inquirer/external-editor';

type MockedPackageKind = 'prompt' | 'barrel' | 'external-editor';

const mockedPackages: Record<string, MockedPackageKind> = {
  ...Object.fromEntries(promptPackages.map((name) => [name, 'prompt' as const])),
  [barrelPackage]: 'barrel',
  [externalEditorPackage]: 'external-editor',
};

/**
 * Wrapping helpers the adapter publishes. Read from `globalThis` when a
 * virtual module is evaluated so the hooks always reach the current screen,
 * even if the adapter module is evaluated again (inlined test runs).
 */
export type NodeMockHarness = {
  wrapPrompt: <Value, Config>(
    prompt: Prompt<Value, Config> | { default: Prompt<Value, Config> },
  ) => Prompt<Value, Config>;
  externalEditor: () => { editAsync: (text: string) => Promise<string> };
};

/**
 * The mocked package a resolved module URL belongs to, if any, with the
 * package root directory URL. Matching the resolved URL (rather than the
 * specifier) catches imports made through a deep path or a file URL, and
 * works the same under pnpm and Yarn PnP layouts — all keep the
 * `node_modules/<name>/` segment.
 *
 * The last `node_modules/` segment is the package the file belongs to: a
 * nested install (a package's own copy of a diverging prompt package, e.g.
 * `node_modules/inquirer/node_modules/@inquirer/prompts/…`) is the inner one.
 */
function mockedPackageOf(url: string): { name: string; root: string } | undefined {
  if (!url.startsWith('file:')) return undefined;
  // `package.json` lookups must keep returning the real manifest.
  if (url.endsWith('/package.json')) return undefined;
  const marker = '/node_modules/';
  const markerIndex = url.lastIndexOf(marker);
  if (markerIndex === -1) return undefined;
  const afterMarker = markerIndex + marker.length;
  // The package name is the first path segment after the marker: a scoped
  // name spans two (`@scope/name`).
  const match = /^((?:@[^/]+\/)?[^/]+)\//.exec(url.slice(afterMarker));
  if (!match) return undefined;
  const name = match[1]!;
  // `hasOwn`: a package named after an Object.prototype member (`constructor`,
  // `toString`, …) must not read as a mocked package.
  if (!Object.hasOwn(mockedPackages, name)) return undefined;
  return { name, root: url.slice(0, afterMarker + match[0].length) };
}

/**
 * Source of the virtual module standing in for a mocked package: the real
 * package, with the prompt functions (or the editor) wrapped for the screen.
 * Generated without top-level await so `require()` of an ESM-only prompt
 * package keeps working.
 */
function virtualModuleSource(pkg: string, realUrl: string): string {
  const specifier = JSON.stringify(realUrl);
  const harness = `globalThis[Symbol.for(${JSON.stringify(harnessKey)})]`;
  const kind = mockedPackages[pkg];

  if (kind === 'barrel') {
    // Imported as a namespace: a `@inquirer/prompts` older than one of the
    // prompt packages this adapter knows about must not fail to link.
    const exports = mockedPromptNames
      .map(
        (name) =>
          `export const ${name} = actual.${name} && ${harness}.wrapPrompt(actual.${name});`,
      )
      .join('\n');
    return [
      `import * as actual from ${specifier};`,
      `export * from ${specifier};`,
      exports,
    ].join('\n');
  }

  if (kind === 'external-editor') {
    return [
      `export * from ${specifier};`,
      `export const editAsync = ${harness}.externalEditor().editAsync;`,
    ].join('\n');
  }

  return [
    `import actual from ${specifier};`,
    `export * from ${specifier};`,
    `export default ${harness}.wrapPrompt(actual);`,
  ].join('\n');
}

function virtualUrl(pkg: string, realUrl: string): string {
  return `${virtualDirectory}${pkg}.js?real=${encodeURIComponent(realUrl)}`;
}

function virtualModuleOf(url: string): { pkg: string; realUrl: string } {
  const parsed = new URL(url);
  const directoryPath = new URL(virtualDirectory).pathname;
  // Strip the virtual directory prefix and the `.js` extension the URL carries.
  const pkg = parsed.pathname.slice(directoryPath.length, -'.js'.length);
  const realUrl = parsed.searchParams.get('real');
  if (!realUrl) throw new Error(`@inquirer/testing: malformed mock URL ${url}`);
  return { pkg, realUrl };
}

/**
 * Register the Node module hooks redirecting the installed prompt packages to
 * their screen-wrapped stand-ins. Idempotent: a worker process gets the hooks
 * once, however many times the adapter module is evaluated.
 */
export function installNodeModuleMocking(harness: NodeMockHarness): void {
  const globalStore = globalThis as typeof globalThis & {
    [key: symbol]: unknown;
  };
  // Publish the helpers first: the hooks look them up on `globalThis`.
  globalStore[Symbol.for(harnessKey)] = harness;

  if (globalStore[Symbol.for('@inquirer/testing/hooks')]) return;
  // `registerHooks` exists from Node 22.15/23.5 on (all supported versions
  // here); on a runtime without it, the `vi.mock()` registry still covers
  // inlined modules and installed packages keep the old behavior.
  if (typeof registerHooks !== 'function') return;
  globalStore[Symbol.for('@inquirer/testing/hooks')] = true;

  registerHooks({
    resolve(specifier, context, nextResolve) {
      const result = nextResolve(specifier, context);
      // A virtual module must be able to import the real package it wraps.
      if (context.parentURL?.startsWith(virtualDirectory)) return result;
      if (result.format === 'json') return result;
      const mocked = mockedPackageOf(result.url);
      if (!mocked) return result;
      // Internal imports of a mocked package (its own sub-modules) must stay
      // the real ones: only the package entry point is replaced.
      if (context.parentURL?.startsWith(mocked.root)) return result;
      return {
        url: virtualUrl(mocked.name, result.url),
        format: 'module',
        shortCircuit: true,
      };
    },
    load(url, context, nextLoad) {
      if (!url.startsWith(virtualDirectory)) return nextLoad(url, context);
      const { pkg, realUrl } = virtualModuleOf(url);
      return {
        format: 'module',
        source: virtualModuleSource(pkg, realUrl),
        shortCircuit: true,
      };
    },
  });
}
