/* oxlint-disable typescript/no-unsafe-type-assertion -- the fixture packages are
written by this test: their module shape is a contract asserted where they load */
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import type { Prompt } from '@inquirer/type';
// The adapter installs the Node module hooks on import: importing it first is
// the documented contract, and everything below imports files that live in a
// `node_modules` tree, the way installed packages do.
import { screen } from '@inquirer/testing/vitest';

// Vitest externalizes `node_modules`, so an installed package is imported by
// Node itself and the adapter's `vi.mock()` registry never sees it. These
// fixtures stand in for installed packages: real files under
// `<tmp>/node_modules/@inquirer/<name>/`, imported natively.
const fixtureDir = fs.mkdtempSync(path.join(os.tmpdir(), 'inquirer-testing-installed-'));

/** Write an installed-shaped ESM package, returning its directory. */
function installPackage(name: string, files: Record<string, string>): string {
  const packageDir = path.join(fixtureDir, 'node_modules', ...name.split('/'));
  fs.mkdirSync(packageDir, { recursive: true });
  fs.writeFileSync(
    path.join(packageDir, 'package.json'),
    JSON.stringify({
      name,
      version: '1.0.0',
      type: 'module',
      exports: { '.': './index.js' },
    }),
  );
  for (const [file, source] of Object.entries(files)) {
    const target = path.join(packageDir, file);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, source);
  }
  return packageDir;
}

/**
 * A minimal prompt in the shape `@inquirer/core` produces: it renders to
 * `context.output` and resolves from `context.input` — so it only reaches the
 * screen when its context is the wrapped one.
 */
const promptSource = `
import { subModuleValue } from './lib/sub-module.js';

export const namedExport = subModuleValue;

export default function installedPrompt(config, context) {
  context.output.write('? ' + config.message);
  return new Promise((resolve) => {
    context.input.once('data', (chunk) => resolve(String(chunk).trim()));
  });
}
`;

const inputDir = installPackage('@inquirer/input', {
  'index.js': promptSource,
  // Sub-modules of a mocked package must keep loading for real: redirecting
  // them to the prompt module would fail (it has no default export).
  'lib/sub-module.js': `export const subModuleValue = 'from-sub-module';\n`,
});

// The real barrel re-exports the ten prompt packages; this one re-exports a
// single prompt, which the adapter must tolerate (its peers accept older
// `@inquirer/prompts` that lack some of the prompts).
const promptsDir = installPackage('@inquirer/prompts', {
  'index.js': `
export class Separator {}
export { default as input } from '../input/index.js';
`,
});

const externalEditorDir = installPackage('@inquirer/external-editor', {
  'index.js': `
export class ExternalEditor {}
export function editAsync() {
  throw new Error('spawned the real editor');
}
`,
});

const otherPackageDir = installPackage('other-prompt-package', {
  'index.js': `export default function otherPrompt() { return 'not mocked'; }\n`,
});

// A dependency can carry its own copy of a prompt package (a diverging
// version): the inner `node_modules` is the package the file belongs to.
const outerPackageDir = installPackage('outer-package', {
  'index.js': `export const outer = 'outer';\n`,
  'node_modules/@inquirer/input/package.json': JSON.stringify({
    name: '@inquirer/input',
    version: '0.0.1',
    type: 'module',
    exports: { '.': './index.js' },
  }),
  'node_modules/@inquirer/input/index.js': `
export default function nestedPrompt(config, context) {
  context.output.write('? ' + config.message);
  return new Promise((resolve) => {
    context.input.once('data', (chunk) => resolve(String(chunk).trim()));
  });
}
`,
});

// Named after an Object.prototype member: only the mocked packages may match.
const constructorNamedDir = installPackage('constructor', {
  'index.js': `export default function notAPrompt() { return 'not mocked'; }\n`,
});

/** Import a fixture module natively; the caller types the result. */
async function importFixture(url: string): Promise<unknown> {
  const loaded: unknown = await import(url);
  return loaded;
}

/** Require a fixture module through Node's CommonJS loader. */
function requireFixture(file: string): unknown {
  const loaded: unknown = createRequire(import.meta.url)(file);
  return loaded;
}

const fileUrl = (file: string) => pathToFileURL(file).href;
const entry = (dir: string) => fileUrl(path.join(dir, 'index.js'));

type InstalledPrompt = {
  default: Prompt<string, { message: string }>;
  namedExport: string;
};

type BarrelModule = {
  input: Prompt<string, { message: string }>;
  Separator: unknown;
};

afterAll(() => {
  fs.rmSync(fixtureDir, { recursive: true, force: true });
});

describe('vitest adapter: prompts imported from installed packages', () => {
  it('wraps a prompt package default export for the screen', async () => {
    const installed = (await importFixture(entry(inputDir))) as InstalledPrompt;

    const answer = installed.default({ message: 'Your name' });
    expect(screen.getScreen()).toContain('Your name');
    screen.type('ada\n');

    await expect(answer).resolves.toBe('ada');
    // The package's own sub-module import was left alone.
    expect(installed.namedExport).toBe('from-sub-module');
  });

  it('wraps the barrel re-exporting prompt packages, passing other exports through', async () => {
    const barrel = (await importFixture(entry(promptsDir))) as BarrelModule;

    expect(barrel.Separator).toBeInstanceOf(Function);
    const answer = barrel.input({ message: 'Pick one' });
    expect(screen.getScreen()).toContain('Pick one');
    screen.type('vanilla\n');

    await expect(answer).resolves.toBe('vanilla');
  });

  it('replaces the external editor an installed prompt would spawn', async () => {
    const externalEditor = (await importFixture(entry(externalEditorDir))) as {
      editAsync: (text: string) => Promise<string>;
    };

    // The real `editAsync` throws; the mock captures screen input instead.
    const answer = externalEditor.editAsync('draft');
    screen.type('typed in the screen');
    screen.keypress('enter');

    await expect(answer).resolves.toBe('typed in the screen');
  });

  it('wraps an installed prompt package required from CommonJS', async () => {
    const required = requireFixture(path.join(inputDir, 'index.js')) as InstalledPrompt;

    const answer = required.default({ message: 'CJS name' });
    expect(screen.getScreen()).toContain('CJS name');
    screen.type('ada\n');

    await expect(answer).resolves.toBe('ada');
  });

  it('leaves packages outside the mocked set untouched', async () => {
    const other = (await importFixture(entry(otherPackageDir))) as {
      default: () => string;
    };

    expect(String(other.default)).toContain('function otherPrompt');
    expect(other.default()).toBe('not mocked');
  });

  it('wraps a prompt package nested in another package node_modules', async () => {
    const nested = (await importFixture(
      fileUrl(
        path.join(outerPackageDir, 'node_modules', '@inquirer', 'input', 'index.js'),
      ),
    )) as { default: Prompt<string, { message: string }> };

    const answer = nested.default({ message: 'Nested name' });
    expect(screen.getScreen()).toContain('Nested name');
    screen.type('ada\n');

    await expect(answer).resolves.toBe('ada');
  });

  it('leaves a package named after an Object.prototype member untouched', async () => {
    const named = (await importFixture(entry(constructorNamedDir))) as {
      default: () => string;
    };

    expect(String(named.default)).toContain('function notAPrompt');
    expect(named.default()).toBe('not mocked');
  });

  it('keeps package manifests importable', async () => {
    const manifest = (await importFixture(
      fileUrl(path.join(inputDir, 'package.json')),
    )) as {
      name: string;
    };

    expect(manifest.name).toBe('@inquirer/input');
  });
});
