# Repository Guidelines

Yarn workspaces monorepo: `packages/core` is the prompt framework (hooks, theme, keys), each prompt lives in `packages/<prompt>/src`, `packages/inquirer` is the legacy `inquirer` package, `packages/testing` the test utilities, `integration/*` runs the built packages under cjs, esm, deno, jest and vitest, `tools/*` is repo tooling. `dist/` is generated. Releases: the `inquirer-release` skill.

## Commands and hooks

- Iterate with `yarn vitest --run packages` (`-u` updates snapshots); the pre-push hook runs commitlint, then `yarn pretest && yarn test`.
- The pre-commit hook runs oxfmt and `oxlint --fix` on staged files: don't format by hand.
- After adding or moving a workspace, run `yarn setup`.

## Code

- `type`, not `interface`, for object shapes; no `I` prefix (`EditorParams`).
- Reuse the codebase's types (`Question<A>` from `packages/inquirer/src/types.ts`, `<A extends Answers>`) over `Record<string, unknown>`; `unknown` over `any`; extend with intersections (`Type & { prop: T }`), never a cast.
- Fix the type rather than add an `oxlint-disable` comment.
- Async is Promise-based: no `(err, result)` callbacks, no `setImmediate` to defer; wrap event emitters (`child_process.spawn`) in `new Promise(...)`.
- Error classes: `override name = 'ErrorName'` as a class field, `{ cause }` passed to `super()`, no `originalError` field, no copyright header.

## Error messages

Applies to every thrown error and every message a prompt shows, in English and every locale (`packages/i18n/src/locales/*.ts`, README examples).

- State a fact in the library's voice; never address the reader (no "You must…", no imperative like fr `Répondez avec…`).
  ✗ `You must select at least one item` → ✓ `At least one choice must be selected` (fr `Au moins une option doit être sélectionnée`).
- Name the concrete thing: the key, value or character the reader wrote, then what to write instead. No reader should ask "which key? which value? thrown from where?".
  ✗ `the terminal reports no ctrl or shift with this character` → ✓ `[@inquirer/core] Unknown modifier "hyper" in the shortcut "hyper+a": use ctrl or shift.` (`packages/core/src/lib/key.ts`).
- Throw `ValidationError` (`packages/core/src/lib/errors.ts`) prefixed with the package tag, `[@inquirer/core] `. Older `[select prompt]`, `[Inquirer]` or untagged messages are not the pattern.
- Validate where the value is configured (a theme in `makeTheme`, a shortcut in `key.ts`), so the error fires at setup with the value in hand, not on a later keypress.
- Prefer an error that prevents the mistake to a README paragraph that explains it.
- A translation matches its English: where the English still says "You", so does the translation; a new or edited string is factual in English and every locale.

## Tests

- Unit tests are `*.vitest.ts` (Jest: `*.jest.ts`) beside their source in `src/`. A new test-file pattern goes everywhere CONTRIBUTING.md ("Publishing new versions") lists.
- Few, focused tests: reuse existing stubs and fixtures, no custom mocks; test a behavior shared by all prompts through an existing prompt; assert behavior, not implementation.
- Property tests are `*.prop.vitest.ts` with `@fast-check/vitest` (`fc`, `test.prop`); keep `numRuns` modest (most suites use 30 to 60).
- Write one when a rule must hold over an input space you can't enumerate by hand: any key sequence, choice shape, terminal width, or order of async settles (`fc.scheduler()`). Shape the generators so a failing case reads as its scenario.
- Not for a named behavior or a bug repro: an example test that fails before the fix says more. A property must be able to fail: no property around one fixed case, no tautology restating the implementation.

## Commits and pull requests

- Conventional Commits, package as scope: `feat(@inquirer/checkbox): add fuzzy search`. PRs are squash-merged, the title becoming the subject plus ` (#123)`: keep it under ~90 characters (commitlint caps headers at 100).
- A PR states what changed, the commands run and the linked issue; a UX change adds a recording or screenshot.
