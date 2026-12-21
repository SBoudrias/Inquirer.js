import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// Consumer-shaped check: the prompt packages the Jest adapter mocks are
// optional peer dependencies, so importing `@inquirer/testing/jest` must work
// in a project where only the prompt package the test uses is installed.
//
// The fixture is a temp project resolved separately from the monorepo: Jest
// resolves a module relative to the file requiring it, so a copy of the
// adapter living there sees only the fixture's `node_modules` — a copy of the
// adapter sources, its runtime dependencies, and `@inquirer/input`, none of
// the other optional prompt packages. Importing the fixture adapter throws at
// load time if it eagerly resolves the packages it mocks (jest.mock() does,
// unlike the guarded jest.doMock() registration).
const repoRoot = path.resolve(import.meta.dirname, '../../..');
const testingSrcDir = path.resolve(import.meta.dirname);
const fixtureDir = fs.mkdtempSync(path.join(os.tmpdir(), 'inquirer-testing-jest-'));

// The adapter sources stay outside node_modules so Jest transforms their
// TypeScript, and outside the repo so resolution never reaches the monorepo's
// installed prompt packages.
const adapterSrc = path.join(fixtureDir, 'adapter', 'src');
fs.mkdirSync(adapterSrc, { recursive: true });
for (const file of fs.readdirSync(testingSrcDir)) {
  if (
    file.endsWith('.ts') &&
    !file.endsWith('.vitest.ts') &&
    !file.endsWith('.jest.ts') &&
    file !== 'vitest.ts'
  ) {
    fs.copyFileSync(path.join(testingSrcDir, file), path.join(adapterSrc, file));
  }
}

// Runtime dependencies of the adapter, plus the single prompt package this
// fixture consumer uses; every other optional peer is absent.
const nodeModules = path.join(fixtureDir, 'node_modules');
const packages: [from: string, to: string][] = [
  ['packages/input', path.join('@inquirer', 'input')],
  ['node_modules/@xterm/headless', path.join('@xterm', 'headless')],
  ['node_modules/mute-stream', 'mute-stream'],
];
for (const [from, to] of packages) {
  const target = fs.realpathSync(path.join(repoRoot, from));
  const destination = path.join(nodeModules, to);
  fs.mkdirSync(path.dirname(destination), { recursive: true });
  fs.symlinkSync(target, destination, process.platform === 'win32' ? 'junction' : 'dir');
}

const consumerDir = path.join(fixtureDir, 'consumer');
fs.mkdirSync(consumerDir, { recursive: true });
const consumerPath = path.join(consumerDir, 'app.ts');
fs.writeFileSync(
  consumerPath,
  `import input from '@inquirer/input';

export function run(): Promise<string> {
  return input({ message: 'Your name' });
}

export function loadSelect(): unknown {
  return require('@inquirer/select');
}
`,
);

const adapterPath = path.join(adapterSrc, 'jest.ts');
const { screen } = jest.requireActual<typeof import('./jest.ts')>(adapterPath);
const consumer = jest.requireActual<{
  run: () => Promise<string>;
  loadSelect: () => unknown;
}>(consumerPath);

afterAll(() => {
  fs.rmSync(fixtureDir, { recursive: true, force: true });
});

test('adapter imports with only one optional prompt package installed', async () => {
  const answer = consumer.run();
  expect(screen.getScreen()).toContain('Your name');
  screen.type('ada');
  screen.keypress('enter');
  expect(await answer).toBe('ada');
});

test('missing prompt package stays unresolvable from the consumer', () => {
  expect(() => consumer.loadSelect()).toThrow(/Cannot find module/);
});
