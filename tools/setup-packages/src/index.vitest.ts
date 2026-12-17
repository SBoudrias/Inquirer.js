import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { parse as parseJsonc } from '@mem-fs/jsonc';
import { setupPackages } from './index.ts';
import { createWorkspaceStore } from './utils/store.ts';

const tempDirs: string[] = [];
const originalArgv = process.argv;
const originalExitCode = process.exitCode;

afterEach(async () => {
  process.argv = originalArgv;
  process.exitCode = originalExitCode;
  vi.restoreAllMocks();
  await Promise.all(tempDirs.map((dir) => fs.rm(dir, { recursive: true, force: true })));
  tempDirs.length = 0;
});

async function writeJson(filepath: string, value: unknown) {
  await fs.mkdir(path.dirname(filepath), { recursive: true });
  await fs.writeFile(filepath, JSON.stringify(value, null, 2) + '\n');
}

async function readJson<T = Record<string, unknown>>(filepath: string): Promise<T> {
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion
  return parseJsonc(await fs.readFile(filepath, 'utf8')) as T;
}

async function exists(filepath: string) {
  return fs
    .access(filepath)
    .then(() => true)
    .catch(() => false);
}

/**
 * Create a one-package workspace in a temp dir, with the given app
 * package.json.
 */
async function makeWorkspace(
  app: Record<string, unknown> = {
    name: 'app',
    version: '1.0.0',
    private: true,
    exports: { '.': './src/index.ts' },
  },
) {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), 'setup-packages-'));
  tempDirs.push(cwd);
  await writeJson(path.join(cwd, 'package.json'), {
    name: 'root',
    private: true,
    workspaces: ['packages/*'],
    engines: { node: '>=20.17.0' },
  });
  await writeJson(path.join(cwd, 'packages/app/package.json'), app);
  await fs.mkdir(path.join(cwd, 'packages/app/src'), { recursive: true });
  await fs.writeFile(path.join(cwd, 'packages/app/src/index.ts'), '');
  return cwd;
}

// Paths inside a temp workspace; absolute, so the tests never depend on
// process.cwd() (which cannot be changed with process.chdir() in worker
// threads — the threads pool runs this file).
function inWorkspace(cwd: string, file: string) {
  return path.join(cwd, file);
}

describe('setupPackages', () => {
  it('writes missing setup files in write mode', async () => {
    const cwd = await makeWorkspace();

    const drift = await setupPackages({ check: false, cwd });

    expect(drift).toEqual([]);
    expect(await readJson(inWorkspace(cwd, 'packages/app/tsconfig.json'))).toMatchObject({
      extends: '@repo/tsconfig',
    });
    expect(await readJson(inWorkspace(cwd, 'packages/app/package.json'))).toMatchObject({
      engines: { node: '>=20.17.0' },
      scripts: { tsc: 'tsc' },
    });
  });

  it('reports drift without writing files in check mode', async () => {
    const originalPackageJson = {
      name: 'app',
      version: '1.0.0',
      private: true,
      exports: { '.': './src/index.ts' },
    };
    const cwd = await makeWorkspace(originalPackageJson);

    const drift = await setupPackages({ check: true, cwd });

    const outdated = drift.find((line) => line.includes('package.json is outdated'));
    expect(outdated).toContain('engines');
    expect(drift).toContain('packages/app/tsconfig.json is missing');
    // Nothing was written
    expect(await readJson(inWorkspace(cwd, 'packages/app/package.json'))).toEqual(
      originalPackageJson,
    );
    expect(await exists(inWorkspace(cwd, 'packages/app/tsconfig.json'))).toBe(false);
  });

  it('reports no drift once files are normalized', async () => {
    const cwd = await makeWorkspace();

    await setupPackages({ check: false, cwd });
    const drift = await setupPackages({ check: true, cwd });

    expect(drift).toEqual([]);
  });

  it('reports drift when a generated file is stale', async () => {
    const cwd = await makeWorkspace();

    await setupPackages({ check: false, cwd });

    // Introduce drift by hand
    await writeJson(inWorkspace(cwd, 'packages/app/package.json'), {
      ...(await readJson(inWorkspace(cwd, 'packages/app/package.json'))),
      scripts: { tsc: 'tsc --skipLibCheck' },
    });

    const drift = await setupPackages({ check: true, cwd });

    expect(drift).toEqual(['packages/app/package.json is outdated (scripts.tsc)']);
  });

  it('ignores array and object key ordering differences (oxfmt normalizes them)', async () => {
    const cwd = await makeWorkspace({
      name: 'app',
      version: '1.0.0',
      keywords: ['zebra', 'apple'],
      exports: { '.': './src/index.ts' },
    });

    await setupPackages({ check: false, cwd });

    // Reorder the keywords array and the top-level object keys
    const pkg = await readJson(inWorkspace(cwd, 'packages/app/package.json'));
    const keywords = pkg['keywords'];
    if (!Array.isArray(keywords)) {
      throw new TypeError('expected the normalized package.json to have keywords');
    }
    await writeJson(inWorkspace(cwd, 'packages/app/package.json'), {
      ...Object.fromEntries(Object.entries(pkg).toReversed()),
      keywords: keywords.toReversed(),
    });

    const drift = await setupPackages({ check: true, cwd });

    expect(drift).toEqual([]);
  });

  it('leaves up-to-date files untouched in write mode (no rewrite, no mtime churn)', async () => {
    const cwd = await makeWorkspace();

    await setupPackages({ check: false, cwd });
    const file = inWorkspace(cwd, 'packages/app/package.json');
    const before = await fs.readFile(file, 'utf8');
    const { mtimeMs } = await fs.stat(file);
    await new Promise((resolve) => setTimeout(resolve, 10));

    await setupPackages({ check: false, cwd });

    expect(await fs.readFile(file, 'utf8')).toBe(before);
    expect((await fs.stat(file)).mtimeMs).toBe(mtimeMs);
  });
});

describe('JSONC comments survive the pipeline', () => {
  // Normalize the workspace first, so the tests below drift only in the
  // file each one rewrites.
  async function makeNormalizedWorkspace() {
    const cwd = await makeWorkspace();
    await setupPackages({ check: false, cwd });
    return cwd;
  }

  it('leaves a commented tsconfig.json byte-identical when nothing changes', async () => {
    const cwd = await makeNormalizedWorkspace();
    // A commented tsconfig that already satisfies every rule.
    const tsconfig = [
      '{',
      '  // Which base configuration to extend',
      '  "extends": "@repo/tsconfig",',
      '  /* Files the compiler includes */',
      '  "include": ["src"],',
      '  "exclude": ["src/**/*.vitest.ts", "src/**/*.jest.ts"],',
      '  "compilerOptions": {',
      '    "outDir": "dist", // where the build lands',
      '    "rootDir": "src",',
      '    "types": ["node"]',
      '  }',
      '}',
      '',
    ].join('\n');
    await fs.writeFile(path.join(cwd, 'packages/app/tsconfig.json'), tsconfig);

    const drift = await setupPackages({ check: true, cwd });
    expect(drift).toEqual([]);

    await setupPackages({ check: false, cwd });
    expect(await fs.readFile(path.join(cwd, 'packages/app/tsconfig.json'), 'utf8')).toBe(
      tsconfig,
    );
  });

  it('keeps comments when a rule changes values around them', async () => {
    const cwd = await makeNormalizedWorkspace();
    // A commented tsconfig missing the wiring the rules add.
    const tsconfig = [
      '{',
      '  // Base configuration',
      '  "extends": "@repo/tsconfig",',
      '  "compilerOptions": {',
      '    /* Which standard libraries to include */',
      '    "lib": ["es2023"]',
      '  }',
      '}',
      '',
    ].join('\n');
    await fs.writeFile(path.join(cwd, 'packages/app/tsconfig.json'), tsconfig);

    const drift = await setupPackages({ check: true, cwd });
    expect(drift).toEqual([
      'packages/app/tsconfig.json is outdated (compilerOptions.outDir, compilerOptions.rootDir, compilerOptions.types, include, exclude)',
    ]);

    await setupPackages({ check: false, cwd });
    const written = await fs.readFile(
      path.join(cwd, 'packages/app/tsconfig.json'),
      'utf8',
    );
    expect(written).toContain('// Base configuration');
    expect(written).toContain('/* Which standard libraries to include */');
    // The untouched `lib` value survives (jsonc-parser may reflow its
    // formatting around the inserted properties; oxfmt re-normalizes it).
    expect(written).toContain('"es2023"');
    expect(await readJson(path.join(cwd, 'packages/app/tsconfig.json'))).toMatchObject({
      include: ['src'],
      compilerOptions: { outDir: 'dist', rootDir: 'src', types: ['node'] },
    });
  });

  it('keeps comments in a package.json the rules update', async () => {
    const cwd = await makeNormalizedWorkspace();
    // The rules regenerate the fields this fixture omits (here:
    // devDependencies and engines), around the comment it carries.
    const pkg = [
      '{',
      '  "name": "app",',
      '  "version": "1.0.0",',
      '  // Only published packages set these',
      '  "private": true,',
      '  "exports": {',
      '    ".": "./src/index.ts",',
      '    "./package.json": "./package.json"',
      '  }',
      '}',
      '',
    ].join('\n');
    await fs.writeFile(path.join(cwd, 'packages/app/package.json'), pkg);

    await setupPackages({ check: false, cwd });

    const written = await fs.readFile(
      path.join(cwd, 'packages/app/package.json'),
      'utf8',
    );
    expect(written).toContain('// Only published packages set these');
    expect(written).toContain('"@repo/tsconfig"');
  });
});

describe('setup-packages --check', () => {
  it('lists the drifted files, then says how to fix them', async () => {
    const cwd = await makeWorkspace();
    let stderr = '';
    vi.spyOn(process.stderr, 'write').mockImplementation((chunk) => {
      stderr += String(chunk);
      return true;
    });
    // The CLI reads the workspace from process.cwd(); point it at the temp
    // workspace (process.chdir() is unavailable in worker threads).
    vi.spyOn(process, 'cwd').mockReturnValue(cwd);
    process.argv = [process.execPath, 'setup-packages', '--check'];

    await import('./bin.ts');

    expect(process.exitCode).toBe(1);
    expect(stderr).toContain('[would fix] packages/app/tsconfig.json is missing.\n');
    expect(stderr).toMatch(
      /Run `yarn setup-packages` to regenerate the setup files above\.\n$/,
    );
  });
});

describe('createWorkspaceStore', () => {
  it('stages only files whose rendered text differs from disk', async () => {
    const cwd = await fs.mkdtemp(path.join(os.tmpdir(), 'setup-store-'));
    tempDirs.push(cwd);
    const file = path.join(cwd, 'untracked.json');
    await fs.writeFile(file, '{\n  "a": 1\n}\n');

    const store = createWorkspaceStore(cwd);
    // Staging values already on disk reports an empty drift (the text is
    // byte-identical; the formatting of the two sides happens to match too).
    const staged = store.stageJSON('untracked.json', { a: 1 });
    expect(staged).toEqual({ kind: 'outdated', paths: [] });

    const modified = store.stageJSON('untracked.json', { a: 2 });
    expect(modified).toEqual({ kind: 'outdated', paths: ['a'] });
    // The store is the source of truth once a file is staged; disk keeps
    // the old text until `commit()`.
    expect(store.readJSON('untracked.json')).toEqual({ a: 2 });
    expect(await fs.readFile(file, 'utf8')).toBe('{\n  "a": 1\n}\n');

    await store.commit();
    expect(await fs.readFile(file, 'utf8')).toBe('{\n  "a": 2\n}\n');

    // A fresh store (the tool always creates one per run) reads the committed
    // text from disk: staging it back drifts nowhere, and the byte-identical
    // write is a no-op at commit (mem-fs-editor keeps the file's mtime).
    const freshStore = createWorkspaceStore(cwd);
    const { mtimeMs } = await fs.stat(file);
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(freshStore.stageJSON('untracked.json', { a: 2 })).toEqual({
      kind: 'outdated',
      paths: [],
    });
    await freshStore.commit();
    expect((await fs.stat(file)).mtimeMs).toBe(mtimeMs);

    const missing = store.stageJSON('new.json', {});
    expect(missing).toEqual({ kind: 'missing' });
  });
});
