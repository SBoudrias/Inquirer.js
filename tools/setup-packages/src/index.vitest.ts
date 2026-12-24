import fs from 'node:fs/promises';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { parse as parseJsonc } from '@mem-fs/jsonc';
import { createTempDirs, writeJson } from '@repo/test-helpers';
import { setupPackages } from './index.ts';

const { makeTempDir, removeTempDirs } = createTempDirs('setup-packages-');
const originalArgv = process.argv;
const originalExitCode = process.exitCode;

afterEach(async () => {
  process.argv = originalArgv;
  process.exitCode = originalExitCode;
  vi.restoreAllMocks();
  await removeTempDirs();
});

async function readJsonc<T = Record<string, unknown>>(filepath: string): Promise<T> {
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
  const cwd = await makeTempDir();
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
    expect(await readJsonc(inWorkspace(cwd, 'packages/app/tsconfig.json'))).toMatchObject(
      {
        extends: '@repo/tsconfig',
      },
    );
    expect(await readJsonc(inWorkspace(cwd, 'packages/app/package.json'))).toMatchObject({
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
    expect(await readJsonc(inWorkspace(cwd, 'packages/app/package.json'))).toEqual(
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
      ...(await readJsonc(inWorkspace(cwd, 'packages/app/package.json'))),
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
    const pkg = await readJsonc(inWorkspace(cwd, 'packages/app/package.json'));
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
    // A mtime far enough in the past that any rewrite would show in it.
    const past = new Date('2000-01-01T00:00:00.000Z');
    await fs.utimes(file, past, past);

    await setupPackages({ check: false, cwd });

    expect(await fs.readFile(file, 'utf8')).toBe(before);
    expect((await fs.stat(file)).mtime.toISOString()).toBe(past.toISOString());
  });

  it('lists at most 10 differing paths, then elides the rest', async () => {
    const cwd = await makeWorkspace({
      name: 'app',
      version: '1.0.0',
      keywords: ['a'],
      author: 'nobody',
      license: 'none',
      repository: 'https://gitlab.com/o/r.git',
      homepage: 'https://example.com',
      files: ['src'],
      sideEffects: true,
      engines: { node: '>=18' },
      scripts: { tsc: 'tsc --watch' },
      exports: { '.': './src/index.ts' },
      publishConfig: { access: 'restricted' },
    });
    // A root carrying the metadata the rules mirror on public packages.
    await writeJson(path.join(cwd, 'package.json'), {
      ...(await readJsonc(path.join(cwd, 'package.json'))),
      author: 'Root Author',
      license: 'MIT',
      keywords: ['inquirer'],
      repository: { type: 'git', url: 'https://github.com/o/r.git' },
    });
    await fs.writeFile(inWorkspace(cwd, 'packages/app/README.md'), '');

    const drift = await setupPackages({ check: true, cwd });

    const outdated = drift.find((line) => line.includes('package.json is outdated'));
    const listed = /\((.+)\)$/.exec(outdated ?? '')?.[1]?.split(', ') ?? [];
    // The 10 first paths, then the ellipsis marker.
    expect(listed).toHaveLength(11);
    expect(listed.at(-1)).toBe('…');
  });

  it('throws on a package.json it cannot parse', async () => {
    const cwd = await makeWorkspace();
    await fs.writeFile(inWorkspace(cwd, 'packages/app/package.json'), '{ "name": ');

    await expect(setupPackages({ check: true, cwd })).rejects.toThrow(
      'Could not parse JSON in file: packages/app/package.json',
    );
  });

  it('keeps a file without a final newline from gaining one', async () => {
    const cwd = await makeWorkspace();
    const file = inWorkspace(cwd, 'packages/app/package.json');
    await fs.writeFile(
      file,
      '{\n  "name": "app",\n  "version": "1.0.0",\n  "private": true,\n  "exports": { ".": "./src/index.ts" }\n}',
    );

    await setupPackages({ check: false, cwd });

    const written = await fs.readFile(file, 'utf8');
    expect(written).toContain('"@repo/tsconfig"');
    expect(written.endsWith('\n')).toBe(false);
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
    // The untouched `lib` value survives (the JSONC adapter may reflow its
    // formatting around the inserted properties; oxfmt re-normalizes it).
    expect(written).toContain('"es2023"');
    expect(await readJsonc(path.join(cwd, 'packages/app/tsconfig.json'))).toMatchObject({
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
