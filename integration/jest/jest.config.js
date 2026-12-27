// Deliberately bare: no moduleNameMapper, no setupFiles, no mock plumbing. Run
// from an isolated install (see `e2e:jest` in the root package.json), the
// prompt packages sit in `node_modules` the way a consumer installs them, so
// the adapter's `jest.doMock()` registrations have to reach them through
// Jest's own module registry — that is the claim this fixture proves.
/** @type {import('jest').Config} */
export default {
  // Jest's default testMatch only covers .js/.jsx/.ts/.tsx, not the .mjs the
  // fixture is written in (like integration/vitest).
  testMatch: ['<rootDir>/test/*.test.mjs'],
  // The isolated copy lives in a temp directory the haste map has no watchman
  // project for: with watchman installed and running (a dev laptop), the crawl
  // waits 60s for a cookie file before falling back to the node crawler.
  watchman: false,
  // Jest executes CommonJS: the adapter mocks with `jest.doMock()`, which only
  // intercepts `require()`. @swc/jest compiles the fixture the same way the
  // repo's own *.jest.ts suites are (see the root jest.config.js).
  transform: {
    '^.+\\.m?js$': [
      '@swc/jest',
      {
        jsc: {
          parser: { syntax: 'ecmascript' },
          target: 'es2023',
        },
        module: { type: 'commonjs' },
      },
    ],
    // Only reached when the suite runs inside the monorepo (`turbo test`),
    // where the workspaces resolve to their TypeScript sources. In the
    // isolated install — what this fixture is for — the packages are the built
    // JavaScript above.
    '^.+\\.ts$': [
      '@swc/jest',
      {
        jsc: {
          parser: { syntax: 'typescript' },
          target: 'es2023',
        },
        module: { type: 'commonjs' },
      },
    ],
  },
  // Installed ESM packages the adapter loads through `jest.requireActual()` —
  // the @inquirer/* dist, the legacy `inquirer` package that imports them, and
  // their ESM-only transitive dependencies — must be transformed too, or
  // loading them fails with "Must use import to load ES Module".
  transformIgnorePatterns: [
    '/node_modules/(?!(@inquirer|inquirer|fast-wrap-ansi|fast-string-width|fast-string-truncated-width|wrap-ansi)/)',
  ],
};
