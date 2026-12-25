# Change Log

All notable changes to this project will be documented in this file.
See [Conventional Commits](https://conventionalcommits.org) for commit guidelines.

## [3.0.4](https://github.com/SBoudrias/Inquirer.js/compare/%40inquirer%2Fi18n%403.0.3...%40inquirer%2Fi18n%403.0.4) (2026-12-25)

**Note:** Version bump only for package @inquirer/i18n

## [3.0.3](https://github.com/SBoudrias/Inquirer.js/compare/%40inquirer%2Fi18n%403.0.2...%40inquirer%2Fi18n%403.0.3) (2026-12-21)

**Note:** Version bump only for package @inquirer/i18n

## [3.0.2](https://github.com/SBoudrias/Inquirer.js/compare/%40inquirer%2Fi18n%403.0.1...%40inquirer%2Fi18n%403.0.2) (2026-12-17)

**Note:** Version bump only for package @inquirer/i18n

## [3.0.1](https://github.com/SBoudrias/Inquirer.js/compare/%40inquirer%2Fi18n%403.0.0...%40inquirer%2Fi18n%403.0.1) (2026-12-17)

**Note:** Version bump only for package @inquirer/i18n

# [3.0.0](https://github.com/SBoudrias/Inquirer.js/compare/%40inquirer%2Fi18n%402.0.0...%40inquirer%2Fi18n%402.1.0) (2026-12-13)

### Features

- **@inquirer/editor:** render the help tip on the second line ([#2526](https://github.com/SBoudrias/Inquirer.js/issues/2526)) ([9416b6c](https://github.com/SBoudrias/Inquirer.js/commit/9416b6cfa8675c1ed9b76e5715f0e30cfd8fbf4e))

### Performance Improvements

- defer Intl.Segmenter, external-editor codecs, and i18n Intl fallback ([#2509](https://github.com/SBoudrias/Inquirer.js/issues/2509)) ([711f618](https://github.com/SBoudrias/Inquirer.js/commit/711f618c6152a1abe949b26a4e1142fd26452bd5))

# [2.0.0](https://github.com/SBoudrias/Inquirer.js/compare/%40inquirer%2Fi18n%401.5.1...%40inquirer%2Fi18n%402.0.0) (2026-12-06)

- chore!: drop Node.js 20 support (#2450) ([f85df48](https://github.com/SBoudrias/Inquirer.js/commit/f85df484211f68124285d5a4bfb69b2eea95a118)), closes [#2450](https://github.com/SBoudrias/Inquirer.js/issues/2450) [#2370](https://github.com/SBoudrias/Inquirer.js/issues/2370) [#2449](https://github.com/SBoudrias/Inquirer.js/issues/2449) [#2164](https://github.com/SBoudrias/Inquirer.js/issues/2164) [#2431](https://github.com/SBoudrias/Inquirer.js/issues/2431)

### Features

- **@inquirer/rawlist:** support disabled choices ([#2491](https://github.com/SBoudrias/Inquirer.js/issues/2491)) ([acaa333](https://github.com/SBoudrias/Inquirer.js/commit/acaa33397f7a7a68321bc871e7023dbad1cadcab))

### BREAKING CHANGES

- engines.node is now ^22.22.2 || ^24.15.0 || >=26.0.0
  across all workspaces, dropping support for Node.js 20 and for 22.x/23.x
  versions below those lines.

## [1.5.1](https://github.com/SBoudrias/Inquirer.js/compare/%40inquirer%2Fi18n%401.5.0...%40inquirer%2Fi18n%401.5.1) (2026-12-05)

### Bug Fixes

- **@inquirer/i18n:** use English when the locale is C or POSIX ([#2470](https://github.com/SBoudrias/Inquirer.js/issues/2470)) ([2f9905d](https://github.com/SBoudrias/Inquirer.js/commit/2f9905d89b386d2f1d0a8b5f8902624f188541ba))

# [1.5.0](https://github.com/SBoudrias/Inquirer.js/compare/%40inquirer%2Fi18n%401.4.0...%40inquirer%2Fi18n%401.5.0) (2026-11-21)

### Bug Fixes

- adopt @sindresorhus/tsconfig 9 (exactOptionalPropertyTypes) ([#2407](https://github.com/SBoudrias/Inquirer.js/issues/2407)) ([11e7471](https://github.com/SBoudrias/Inquirer.js/commit/11e7471f6b601274e489556de4f92f034a82fd82))

### Features

- **@inquirer/i18n:** localize the editor validation error ([#2444](https://github.com/SBoudrias/Inquirer.js/issues/2444)) ([3c371d2](https://github.com/SBoudrias/Inquirer.js/commit/3c371d227b6e397f69ac807945ae43aef9f5b390))

### Reverts

- restore Node.js 20 support until the next major ([#2449](https://github.com/SBoudrias/Inquirer.js/issues/2449)) ([6e24763](https://github.com/SBoudrias/Inquirer.js/commit/6e247637d13f019d5681c82d45f2ad81cd272815)), closes [#2370](https://github.com/SBoudrias/Inquirer.js/issues/2370) [#2164](https://github.com/SBoudrias/Inquirer.js/issues/2164) [#2370](https://github.com/SBoudrias/Inquirer.js/issues/2370) [#2431](https://github.com/SBoudrias/Inquirer.js/issues/2431)
