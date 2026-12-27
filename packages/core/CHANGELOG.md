# Change Log

All notable changes to this project will be documented in this file.
See [Conventional Commits](https://conventionalcommits.org) for commit guidelines.

# [14.1.0](https://github.com/SBoudrias/Inquirer.js/compare/%40inquirer%2Fcore%4014.0.2...%40inquirer%2Fcore%4014.1.0) (2026-12-25)

### Bug Fixes

- **@inquirer/core:** move the cursor between rows of a wrapped answer ([#2598](https://github.com/SBoudrias/Inquirer.js/issues/2598)) ([5a9e5a3](https://github.com/SBoudrias/Inquirer.js/commit/5a9e5a3eb45ca105f78f0cd13b86e348bcf21afd))
- **@inquirer/core:** surface useKeypress errors after piped stdin ends ([#2568](https://github.com/SBoudrias/Inquirer.js/issues/2568)) ([a758f73](https://github.com/SBoudrias/Inquirer.js/commit/a758f730abbd65d150f6df30010a93eec7958ee4))
- **core:** keep the input text across a failed validation in the prop test ([#2600](https://github.com/SBoudrias/Inquirer.js/issues/2600)) ([f385449](https://github.com/SBoudrias/Inquirer.js/commit/f385449fc72b94773c980e7de97a10b30cadc04f))

### Features

- loop changes ([#2539](https://github.com/SBoudrias/Inquirer.js/issues/2539)) ([f6a1ca5](https://github.com/SBoudrias/Inquirer.js/commit/f6a1ca538532f3baf92e0e1aae1466afc032e65d))

### Performance Improvements

- **@inquirer/core:** paint once per paste instead of once per character ([#2572](https://github.com/SBoudrias/Inquirer.js/issues/2572)) ([ff4321a](https://github.com/SBoudrias/Inquirer.js/commit/ff4321ad6ac3987399482738181155bfdf714609))

## [14.0.2](https://github.com/SBoudrias/Inquirer.js/compare/%40inquirer%2Fcore%4014.0.1...%40inquirer%2Fcore%4014.0.2) (2026-12-21)

### Bug Fixes

- **@inquirer/core:** keep typed trailing spaces on the prompt line ([#2566](https://github.com/SBoudrias/Inquirer.js/issues/2566)) ([0b5845b](https://github.com/SBoudrias/Inquirer.js/commit/0b5845bff7239729acde8b63ccd3dd8ca3c31521))

## [14.0.1](https://github.com/SBoudrias/Inquirer.js/compare/%40inquirer%2Fcore%4014.0.0...%40inquirer%2Fcore%4014.0.1) (2026-12-17)

### Bug Fixes

- **@inquirer/core:** refresh choice data when reusing an equal batch ([#2558](https://github.com/SBoudrias/Inquirer.js/issues/2558)) ([513be1f](https://github.com/SBoudrias/Inquirer.js/commit/513be1f2184ffd90e9c72eda581593a6bb662e99))

# [14.0.0](https://github.com/SBoudrias/Inquirer.js/compare/%40inquirer%2Fcore%4013.0.0...%40inquirer%2Fcore%4014.0.0) (2026-12-13)

- fix(@inquirer/core)!: remove prompt.cancel() and drop CallSite array (#2530) ([ea11759](https://github.com/SBoudrias/Inquirer.js/commit/ea1175908c747cddbdfb8de4ba7580fdded53694)), closes [#2530](https://github.com/SBoudrias/Inquirer.js/issues/2530)

### Bug Fixes

- **@inquirer/core:** dispose hook store on prompt settlement ([#2529](https://github.com/SBoudrias/Inquirer.js/issues/2529)) ([1f8ad92](https://github.com/SBoudrias/Inquirer.js/commit/1f8ad924d8db2b694f3ff014278305524d7a7f04))
- **@inquirer/core:** register signal-exit outside AsyncLocalStorage ([#2527](https://github.com/SBoudrias/Inquirer.js/issues/2527)) ([7d36c98](https://github.com/SBoudrias/Inquirer.js/commit/7d36c982fe34e27a549443a755bd7eedf2ebda49))
- **@inquirer/core:** run all effect cleanups even when one throws ([#2528](https://github.com/SBoudrias/Inquirer.js/issues/2528)) ([28b0b7b](https://github.com/SBoudrias/Inquirer.js/commit/28b0b7bb25deb4562a45bec29f51445d775dfcd0))

### Features

- **@inquirer/core:** add keepKeypressBuffer context option ([#2525](https://github.com/SBoudrias/Inquirer.js/issues/2525)) ([8a12644](https://github.com/SBoudrias/Inquirer.js/commit/8a126443a1abdb41821b6374f4b97a12ae1388e4))
- **@inquirer/core:** add theme.style.statusLine to compose the main line from named parts ([#2524](https://github.com/SBoudrias/Inquirer.js/issues/2524)) ([e22e004](https://github.com/SBoudrias/Inquirer.js/commit/e22e0041d2b9d0f48b1795fa94541ceec483132c))
- **@inquirer/core:** add useAsyncSource hook; rework search onto it ([4c8acfd](https://github.com/SBoudrias/Inquirer.js/commit/4c8acfd61bdd13fbe7d77da9ece008b469443f72))

### Performance Improvements

- **@inquirer/core:** avoid redundant theme merging in makeTheme and usePrefix ([#2500](https://github.com/SBoudrias/Inquirer.js/issues/2500)) ([fecf229](https://github.com/SBoudrias/Inquirer.js/commit/fecf229b18ce652d92ae8f8830ece82d55bf6282))
- **@inquirer/core:** eliminate per-frame Map, Set, and split allocations in usePagination ([#2504](https://github.com/SBoudrias/Inquirer.js/issues/2504)) ([5f42bbd](https://github.com/SBoudrias/Inquirer.js/commit/5f42bbdc523d463e5ca06664bf82c1eacf57c213))
- **@inquirer/core:** eliminate per-render allocations in hook engine ([#2499](https://github.com/SBoudrias/Inquirer.js/issues/2499)) ([33d8cc7](https://github.com/SBoudrias/Inquirer.js/commit/33d8cc7e3886272b7aa902ecd9e16319b7c3d787))
- **@inquirer/core:** fast-path non-wrapping lines in wrapContent and ScreenManager ([#2496](https://github.com/SBoudrias/Inquirer.js/issues/2496)) ([679ae83](https://github.com/SBoudrias/Inquirer.js/commit/679ae834f9bda7cedf2d75de627eb62e2c9d8dd3))
- **@inquirer/core:** fast-path single-width UI symbols and cache cursor pos ([#2502](https://github.com/SBoudrias/Inquirer.js/issues/2502)) ([3d89c0a](https://github.com/SBoudrias/Inquirer.js/commit/3d89c0a84b0393902a514904920892af6ddf3eda))
- **@inquirer/core:** reuse list store on element-equal choices batches ([#2534](https://github.com/SBoudrias/Inquirer.js/issues/2534)) ([67f705d](https://github.com/SBoudrias/Inquirer.js/commit/67f705d856ff85a025a855568610fd5c66f75485))
- **@inquirer/core:** skip off-screen item renders in usePagination and stabilize useListPrompt refs ([#2498](https://github.com/SBoudrias/Inquirer.js/issues/2498)) ([0e20878](https://github.com/SBoudrias/Inquirer.js/commit/0e208780513b7702ad62789bad4bf2dd5e31fd05))
- **@inquirer/core:** skip redundant checkCursorPos write after render ([#2497](https://github.com/SBoudrias/Inquirer.js/issues/2497)) ([d661efa](https://github.com/SBoudrias/Inquirer.js/commit/d661efac75129184c41a086ff2a6ef0923a73a10))
- **@inquirer/core:** use shared Proxy handler and flat slots in useListPrompt ([#2503](https://github.com/SBoudrias/Inquirer.js/issues/2503)) ([4d1bf67](https://github.com/SBoudrias/Inquirer.js/commit/4d1bf67e96ac7d78a4046f6010156a2698cc22e1))

### BREAKING CHANGES

- Removed the deprecated `prompt.cancel()` method on
  returned prompt promises and the `CancelPromptError` error class from
  `@inquirer/core`. Pass an `AbortSignal` via `context.signal` and handle
  `AbortPromptError` instead.

  - refactor(@inquirer/core): use callerFilename directly without rename

  - test(@inquirer/core): drop Cancel command from lifecycle MBT suite

  - test(@inquirer/core): set isTTY on deferred initial-render tests

# [13.0.0](https://github.com/SBoudrias/Inquirer.js/compare/%40inquirer%2Fcore%4012.1.2...%40inquirer%2Fcore%4013.0.0) (2026-12-06)

- chore!: drop Node.js 20 support (#2450) ([f85df48](https://github.com/SBoudrias/Inquirer.js/commit/f85df484211f68124285d5a4bfb69b2eea95a118)), closes [#2450](https://github.com/SBoudrias/Inquirer.js/issues/2450) [#2370](https://github.com/SBoudrias/Inquirer.js/issues/2370) [#2449](https://github.com/SBoudrias/Inquirer.js/issues/2449) [#2164](https://github.com/SBoudrias/Inquirer.js/issues/2164) [#2431](https://github.com/SBoudrias/Inquirer.js/issues/2431)

### BREAKING CHANGES

- engines.node is now ^22.22.2 || ^24.15.0 || >=26.0.0
  across all workspaces, dropping support for Node.js 20 and for 22.x/23.x
  versions below those lines.

## [12.1.2](https://github.com/SBoudrias/Inquirer.js/compare/%40inquirer%2Fcore%4012.1.1...%40inquirer%2Fcore%4012.1.2) (2026-12-05)

### Bug Fixes

- **@inquirer/core:** reject the prompt when a useKeypress handler throws ([#2486](https://github.com/SBoudrias/Inquirer.js/issues/2486)) ([b9b7024](https://github.com/SBoudrias/Inquirer.js/commit/b9b70248ca428eb7f69298b7715483d8faedaa42))

## [12.1.1](https://github.com/SBoudrias/Inquirer.js/compare/%40inquirer%2Fcore%4012.1.0...%40inquirer%2Fcore%4012.1.1) (2026-11-21)

### Bug Fixes

- **@inquirer/core:** count terminal rows after wrapping ([#2438](https://github.com/SBoudrias/Inquirer.js/issues/2438)) ([51a7e9e](https://github.com/SBoudrias/Inquirer.js/commit/51a7e9e4c5b8446fc9e62784b2ac348153fafc8e))
- **@inquirer/core:** paint state set by effects during a render flush ([#2445](https://github.com/SBoudrias/Inquirer.js/issues/2445)) ([c683e1f](https://github.com/SBoudrias/Inquirer.js/commit/c683e1f0ade4c150960d601ba37b391eb23a0584))
- **@inquirer/core:** reject pending prompts on terminal EOF ([#2428](https://github.com/SBoudrias/Inquirer.js/issues/2428)) ([de32bdf](https://github.com/SBoudrias/Inquirer.js/commit/de32bdf9e2aa403995f7a370ece27f4981b1242a))
- **@inquirer/testing:** emit each typed keypress once and deliver special keys to readline ([#2447](https://github.com/SBoudrias/Inquirer.js/issues/2447)) ([bd24091](https://github.com/SBoudrias/Inquirer.js/commit/bd24091e2a4b0d347d6ffefdc8d6ed0454b68a70))
- strict confirm keyword precedence and plain-decimal number parsing ([#2435](https://github.com/SBoudrias/Inquirer.js/issues/2435)) ([7fc5c8a](https://github.com/SBoudrias/Inquirer.js/commit/7fc5c8a38db0774e7d461c9f67202de9807389d3))

### Reverts

- restore Node.js 20 support until the next major ([#2449](https://github.com/SBoudrias/Inquirer.js/issues/2449)) ([6e24763](https://github.com/SBoudrias/Inquirer.js/commit/6e247637d13f019d5681c82d45f2ad81cd272815)), closes [#2370](https://github.com/SBoudrias/Inquirer.js/issues/2370) [#2164](https://github.com/SBoudrias/Inquirer.js/issues/2164) [#2370](https://github.com/SBoudrias/Inquirer.js/issues/2370) [#2431](https://github.com/SBoudrias/Inquirer.js/issues/2431)
