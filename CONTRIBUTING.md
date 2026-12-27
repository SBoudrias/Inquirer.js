# Contributing to Inquirer

## Project structure overview

Inquirer is setup as a monorepo (using Yarn workspaces and Lerna.) It has been going through a complete rewrite over the last few years, and this is important to understand the structure.

First, there's `packages/inquirer` which is the `inquirer` package you'll find on npm. This is the most used package, and is the old version I wrote a long time ago.

Secondly, there's `packages/core` (npm `@inquirer/core`) which is the new framework developed to build prompts; and especially custom prompts more easily. It expose a hook based state management system akin to how React work. This interface is more intuitive to many FE devs, but the main goals of creating this version was:

1. Lower the needs for a centralized package
2. Drop most dependencies (and mainly the big RxJS dependency)
3. Remove flow management from the core, which I find isn't useful and often leads users to assume they cannot use the JavaScript constructs they know to build their prompt flows (hundreds of support requests on the issue tracker).

The other packages, `packages/input`, `packages/checkbox`, `packages/*` are the new reimplement core prompts from the `inquirer` module, or utility packages.

# Running Inquirer locally

This guide assumes you have an [LTS Node.js](https://nodejs.org/en/about/previous-releases) installed (double check with `node --version`.) You're free to manage the Node install & versions on your own - personally I like [Volta](https://docs.volta.sh/guide/getting-started).

Inquirer is relying on Yarn, you'll need it for things to work as expected. This is now built-in with Node corepack:

```sh
corepack enable
yarn install
```

At this point you should be good to go!

## Running test suite

We're using vitest for all unit tests. And then have a few integration tests with the native Node.js test runner making sure different setups works (like CJS/ESM.)

If you are developing on Windows, you will need to run tests in a bash terminal such as Git Bash so that commands like `chmod` work correctly.

To run everything:

```sh
yarn pretest && yarn test
```

But during development, you'll have a better time running vitest in watch mode for quicker iteration:

```sh
yarn vitest

# or
yarn vitest --ui --coverage
```

## Linting

```sh
yarn oxlint . --fix
yarn oxfmt .
```

Or run everything with `yarn pretest`

## Commit and PR title conventions

PRs are squash-merged, so the PR title becomes the commit subject on `main` — with ` (#<number>)` appended by GitHub. The commitlint gate checks PR titles against this: keep the title a conventional commit (`type(scope): imperative summary`) and short enough that the suffix still fits under the 100-character header limit (~90 characters of your own).

## Type checking

```sh
yarn tsc
```

## Running demos

```sh
yarn demo
```

## Publishing new versions

Releases are staged. CI builds and stages the packages when a release commit lands on `main`; a maintainer approves the staged versions with 2FA before they go live. Publishing authenticates via GitHub OIDC → npm Trusted Publishing — there is no npm token to steal.

Test-file patterns are declared in several places and must stay in sync: `vitest.config.ts` (test discovery and coverage excludes), `lerna.json` (`ignoreChanges`, controls which packages get version-bumped for test-only changes), `turbo.json` and package-level `turbo.json` files (build task inputs), `tools/setup-packages/src/rules/build.ts` (generates every package tsconfig's test excludes), the root `tsconfig.json`, and `.oxlintrc.json`. When adding a new test-file naming convention, update all of them. The convention is name-means-tool for unit tests (`*.vitest.ts` for Vitest, `*.jest.ts` for Jest); the shared integration runners keep their own naming — `integration/{cjs,esm}` use `*.test.cjs`/`*.test.mjs` (node --test), and `integration/deno` runs `integration.test.mjs` under `deno test` (spawning `cases/*.ts` scripts) — all in private packages that lerna never publishes.

### Cut a release

```sh
git checkout main
git pull

yarn install
yarn lerna version --no-private --no-push
# → prompts for a bump per changed package (patch/minor/major each),
#   so a dependency-only bump can stay a patch while a feature ships as
#   a minor. --no-private skips the private workspaces (@repo/*,
#   setup-packages, isolate-monorepo-package and the integration-tests
#   packages), so they are not versioned or tagged. --no-push leaves the
#   commit and tags local for verification before pushing.
#
#   Non-interactive alternative (CI or agents without a tty):
#   `yarn lerna version --conventional-commits --no-private --yes --no-push`
#   derives each package's bump from its commit types (feat → minor,
#   fix → patch, BREAKING CHANGE → major).

git push origin main --follow-tags   # required: the tags must ride along with the push
```

`lerna.json` sets `command.version.excludeDevDependents`, so a package that lists another one only in its `devDependencies` is not versioned when that dependency is bumped. Caret ranges pointing at workspace packages from `devDependencies` (`@inquirer/testing` → `@inquirer/core`, `@inquirer/prompts` → `@inquirer/type`) are therefore not rewritten: yarn links a range to the workspace only while the version satisfies it, so bump them by hand when a package gets a major. The other workspace dev dependency, `@inquirer/i18n` → `@inquirer/ansi`, is a `workspace:*` range and links regardless of version.

The push to `main` triggers `.github/workflows/publish.yml`. A `guard` job checks whether any release tags point at the pushed commit and skips the rest of the workflow when there are none (so regular commits don't re-run the release pipeline):

1. **test** — `yarn install --immutable` + `yarn vitest --run packages`
2. **build** — `yarn tsc`
3. **publish** — `yarn lerna publish from-git --stage --yes --no-git-reset`

`lerna publish from-git` stages every package tagged at HEAD (all tags created by `lerna version` point at the same commit). lerna-lite applies the `publishConfig` manifest overrides (main/types/exports) natively, runs the `prepublishOnly` build and the root `prepack` (README utm rewrite, `package normalize` manifest fixups, exact `@inquirer/type` pin), and stages each package via OIDC Trusted Publishing. The packages are now **staged**, not live.

The `@inquirer/type` dependency is pinned to an exact version in published manifests (`package pin @inquirer/type` runs at `prepack` time). TypeScript type definitions leak into consumers' `tsc` runs, so a semver range on a types package can break downstream builds without any change to the Inquirer.js source (see [#2244](https://github.com/SBoudrias/Inquirer.js/issues/2244)).

Forgot `--follow-tags`? Push the tags afterwards (`git push origin <tag>...`), then re-run the publish workflow on the release commit from the Actions tab — `from-git` reads the tags at that commit, so it will pick them up on the re-run.

### Approve the release

```sh
npm stage list
npm stage view <stage-id>
npm stage approve <stage-id>   # 2FA → package goes live with provenance
```

### First publish of a new package

Trusted Publishing can't be configured until the package exists on npm. Publish once manually:

```sh
cd packages/<name>
npm publish --ignore-scripts --access public   # interactive 2FA
```

Then configure the Trusted Publisher on npmjs.com (GitHub Actions, workflow `publish.yml`, stage-only). Later releases use the tag → stage → approve flow.
