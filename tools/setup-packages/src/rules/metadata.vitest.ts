import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it, onTestFinished } from 'vitest';
import { jsonc } from '@mem-fs/jsonc';
import { create as createMemFs } from 'mem-fs';
import { create as createEditor } from 'mem-fs-editor';
import type { MemFsEditor, MemFsEditorFile } from 'mem-fs-editor';
import type { PackageJson } from 'type-fest';
import { applyMetadataRules, cleanupPackage } from './metadata.ts';

// A file-less editor: the rule only asks `exists`, and these tests stage
// nothing, so a real `cwd` would only tie them to the repo checkout.
const noFiles: Pick<MemFsEditor, 'exists'> = { exists: () => false };

const rootPkg = {
  name: 'root',
  author: 'Root Author',
  license: 'MIT',
  keywords: ['inquirer', 'prompt'],
  repository: { type: 'git', url: 'https://github.com/SBoudrias/Inquirer.js.git' },
  engines: { node: '>=20.17.0' },
};

// An editor rooted at a temp dir holding a README.md, so the rule's `dir` (the
// package path inside it) resolves against it.
async function makeWorkspaceWithReadme() {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), 'setup-metadata-'));
  onTestFinished(() => fs.rm(cwd, { recursive: true, force: true }));
  await fs.mkdir(path.join(cwd, 'packages/app'), { recursive: true });
  await fs.writeFile(path.join(cwd, 'packages/app/README.md'), '');
  return {
    editor: createEditor(createMemFs<MemFsEditorFile>(), { cwd, json: jsonc }),
    dir: 'packages/app',
  };
}

describe('applyMetadataRules', () => {
  it('fills missing structures without clobbering existing values', () => {
    const pkg: PackageJson = { name: 'app', private: true, sideEffects: ['./a.ts'] };

    applyMetadataRules(pkg, {
      rootPkg,
      dir: 'packages/app',
      editor: noFiles,
    });

    expect(pkg.scripts).toEqual({});
    expect(pkg.sideEffects).toEqual(['./a.ts']);
  });

  it('keeps a valid subset engines.node range and replaces any other', () => {
    const engines = (node?: string) => {
      const pkg: PackageJson = { private: true, engines: node ? { node } : {} };
      applyMetadataRules(pkg, {
        rootPkg,
        dir: 'packages/app',
        editor: noFiles,
      });
      return pkg.engines?.['node'];
    };

    expect(engines('>=22.0.0')).toBe('>=22.0.0');
    expect(engines('>=18')).toBe('>=20.17.0');
    expect(engines()).toBe('>=20.17.0');
  });

  it('mirrors the root metadata on public packages and links the README', async () => {
    const { editor, dir } = await makeWorkspaceWithReadme();
    const pkg: PackageJson = { name: '@inquirer/app', keywords: ['prompt'] };

    applyMetadataRules(pkg, { rootPkg, dir, editor });

    expect(pkg).toMatchObject({
      author: 'Root Author',
      license: 'MIT',
      keywords: ['inquirer', 'prompt'],
      publishConfig: { access: 'public' },
      homepage:
        'https://github.com/SBoudrias/Inquirer.js/blob/HEAD/packages/app/README.md',
    });
  });

  it.each([
    'https://github.com/o/r.git',
    'git+https://github.com/o/r.git',
    'git+ssh://git@github.com/o/r.git',
    'git@github.com:o/r.git',
    'github:o/r',
    'o/r',
  ])('links the README from the %s repository', async (repository) => {
    const { editor, dir } = await makeWorkspaceWithReadme();
    const pkg: PackageJson = { name: '@inquirer/app' };

    applyMetadataRules(pkg, { rootPkg: { ...rootPkg, repository }, dir, editor });

    expect(pkg.homepage).toBe('https://github.com/o/r/blob/HEAD/packages/app/README.md');
  });

  it('sets no homepage for a repository that is not on GitHub', async () => {
    const { editor, dir } = await makeWorkspaceWithReadme();
    const pkg: PackageJson = { name: '@inquirer/app' };

    applyMetadataRules(pkg, {
      rootPkg: { ...rootPkg, repository: 'https://gitlab.com/o/r.git' },
      dir,
      editor,
    });

    expect(pkg.homepage).toBeUndefined();
  });

  it('sets no homepage without a README or a root repository', async () => {
    const noReadme: PackageJson = { name: '@inquirer/app' };
    applyMetadataRules(noReadme, {
      rootPkg,
      dir: 'packages/app',
      editor: noFiles,
    });
    expect(noReadme.homepage).toBeUndefined();

    const noRepository: PackageJson = { name: '@inquirer/app' };
    const { repository: _, ...noRepoRootPkg } = rootPkg;
    const { editor, dir } = await makeWorkspaceWithReadme();
    applyMetadataRules(noRepository, { rootPkg: noRepoRootPkg, dir, editor });
    expect(noRepository.homepage).toBeUndefined();
  });
});

describe('cleanupPackage', () => {
  it('strips publishing fields from private packages and drops empty objects', () => {
    const pkg: PackageJson = {
      name: 'app',
      private: true,
      author: 'x',
      keywords: ['k'],
      publishConfig: { access: 'public' },
      files: ['dist'],
      scripts: {},
    };

    expect(cleanupPackage(pkg)).toEqual({ name: 'app', private: true });
  });
});
