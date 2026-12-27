import { defineConfig } from 'vitest/config';

// Deliberately bare: no `test.server.deps.inline` entry. Run from an isolated
// install (see `e2e:vitest` in the root package.json), the prompt packages
// live in `node_modules` the way a consumer installs them, so Vitest
// externalizes them and the adapter has to reach them as installed packages.
export default defineConfig({
  test: {},
});
