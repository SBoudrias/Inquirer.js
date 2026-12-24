import fs from 'node:fs/promises';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createTempDirs, writeJson } from '@repo/test-helpers';
import { readWorkspaceProject } from './workspaces.ts';

const { makeTempDir, removeTempDirs } = createTempDirs('package-workspaces-');

afterEach(async () => {
  await removeTempDirs();
});

describe('readWorkspaceProject', () => {
  it('uses the root package when the project has no workspaces', async () => {
    const cwd = await makeTempDir();
    await writeJson(path.join(cwd, 'package.json'), {
      name: 'root',
    });

    const project = await readWorkspaceProject(cwd);

    expect(project.packages.map((workspace) => workspace.packagePath)).toEqual([
      'package.json',
    ]);
  });

  it('discovers package.json workspace package object patterns', async () => {
    const cwd = await makeTempDir();
    await writeJson(path.join(cwd, 'package.json'), {
      name: 'root',
      private: true,
      workspaces: {
        packages: ['packages/*'],
      },
    });
    await writeJson(path.join(cwd, 'packages/alpha/package.json'), {
      name: 'alpha',
    });

    const project = await readWorkspaceProject(cwd);

    expect(project.packages.map((workspace) => workspace.packagePath)).toEqual([
      'packages/alpha/package.json',
    ]);
  });

  it('discovers pnpm workspace package patterns', async () => {
    const cwd = await makeTempDir();
    await writeJson(path.join(cwd, 'package.json'), {
      name: 'root',
      private: true,
    });
    await fs.writeFile(
      path.join(cwd, 'pnpm-workspace.yaml'),
      ['packages:', '  - packages/*', '  - tools/*'].join('\n'),
    );
    await writeJson(path.join(cwd, 'packages/alpha/package.json'), {
      name: 'alpha',
    });
    await writeJson(path.join(cwd, 'tools/beta/package.json'), {
      name: 'beta',
    });

    const project = await readWorkspaceProject(cwd);

    expect(project.packages.map((workspace) => workspace.packagePath)).toEqual([
      'packages/alpha/package.json',
      'tools/beta/package.json',
    ]);
  });
});
