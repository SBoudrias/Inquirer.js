import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { expect, test } from 'vitest';

const repoRoot = path.resolve(import.meta.dirname, '../../..');
const testingSrcDir = path.resolve(import.meta.dirname);
const jestBin = path.join(repoRoot, 'node_modules', 'jest', 'bin', 'jest.js');
const swcJest = path.join(repoRoot, 'node_modules', '@swc', 'jest');

function runJest(
  args: string[],
  cwd: string,
): Promise<{ code: number | null; output: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [jestBin, ...args], {
      cwd,
      env: { ...process.env, NODE_ENV: 'test', FORCE_COLOR: '0' },
    });

    let output = '';
    child.stdout.on('data', (chunk: Buffer) => {
      output += chunk.toString();
    });
    child.stderr.on('data', (chunk: Buffer) => {
      output += chunk.toString();
    });
    child.on('error', reject);
    child.on('close', (code) => {
      resolve({ code, output });
    });
  });
}

/**
 * Consumer-shaped check: the prompt packages the Jest adapter mocks are
 * optional peer dependencies, so importing `@inquirer/testing/jest` must work
 * in a project where only the prompt package the test uses is installed.
 *
 * The fixture is a temp project whose `node_modules` contains a copy of the
 * adapter sources (so its module resolution starts there), its own runtime
 * dependencies, and `@inquirer/input` — none of the other optional prompt
 * packages. A child Jest run then imports the adapter and drives a prompt.
 * It fails at import time if the adapter eagerly resolves the packages it
 * mocks ([jest.mock] resolves the module name when called, unlike the
 * guarded [jest.doMock] registration).
 */
test('adapter imports with only one optional prompt package installed', async () => {
  const fixtureDir = await fs.mkdtemp(path.join(os.tmpdir(), 'inquirer-testing-jest-'));
  const nodeModules = path.join(fixtureDir, 'node_modules');
  const testingDir = path.join(nodeModules, '@inquirer', 'testing');
  const links: string[] = [];

  try {
    await fs.mkdir(path.join(testingDir, 'src'), { recursive: true });
    const sourceFiles = await fs.readdir(testingSrcDir);
    await Promise.all(
      sourceFiles
        .filter(
          (file) =>
            file.endsWith('.ts') &&
            !file.endsWith('.vitest.ts') &&
            !file.endsWith('.jest.ts') &&
            file !== 'vitest.ts',
        )
        .map((file) =>
          fs.copyFile(path.join(testingSrcDir, file), path.join(testingDir, 'src', file)),
        ),
    );
    await fs.writeFile(
      path.join(testingDir, 'package.json'),
      JSON.stringify({
        name: '@inquirer/testing',
        version: '0.0.0',
        type: 'module',
        exports: { './jest': './src/jest.ts' },
      }),
    );

    // Runtime dependencies of the adapter, plus the single prompt package
    // this fixture consumer uses; every other optional peer is absent.
    const packages: [from: string, to: string][] = [
      ['packages/input', path.join('@inquirer', 'input')],
      ['node_modules/@xterm/headless', path.join('@xterm', 'headless')],
      ['node_modules/mute-stream', 'mute-stream'],
    ];
    for (const [from, to] of packages) {
      const target = await fs.realpath(path.join(repoRoot, from));
      const destination = path.join(nodeModules, to);
      await fs.mkdir(path.dirname(destination), { recursive: true });
      await fs.symlink(
        target,
        destination,
        process.platform === 'win32' ? 'junction' : 'dir',
      );
      links.push(destination);
    }

    await fs.writeFile(
      path.join(fixtureDir, 'app.test.ts'),
      `import { screen } from '@inquirer/testing/jest';
import input from '@inquirer/input';

test('prompt works when only its package is installed', async () => {
  const answer = input({ message: 'Your name' });
  expect(screen.getScreen()).toContain('Your name');
  screen.type('ada');
  screen.keypress('enter');
  expect(await answer).toBe('ada');
});

test('missing prompt packages stay unresolvable', () => {
  expect(() => require('@inquirer/select')).toThrow(/Cannot find module/);
});
`,
    );

    const config = JSON.stringify({
      testEnvironment: 'node',
      transform: {
        '^.+\\.(t|j)s$': [
          swcJest,
          {
            jsc: { parser: { syntax: 'typescript' }, target: 'es2023' },
            module: { type: 'commonjs' },
          },
        ],
      },
      // The copied adapter sources live under node_modules; transform them
      // too (they are TypeScript).
      transformIgnorePatterns: [],
    });

    const result = await runJest(['--config', config, '--runInBand'], fixtureDir);
    expect(result.code, result.output).toBe(0);
    expect(result.output).toMatch(/Tests:\s+2 passed/);
  } finally {
    await Promise.all(links.map((link) => fs.unlink(link).catch(() => {})));
    await fs.rm(fixtureDir, { recursive: true, force: true });
  }
}, 60_000);
