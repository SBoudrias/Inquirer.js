# Change Log

All notable changes to this project will be documented in this file.
See [Conventional Commits](https://conventionalcommits.org) for commit guidelines.

## [7.0.3](https://github.com/SBoudrias/Inquirer.js/compare/%40inquirer%2Feditor%407.0.2...%40inquirer%2Feditor%407.0.3) (2026-12-25)

**Note:** Version bump only for package @inquirer/editor

## [7.0.2](https://github.com/SBoudrias/Inquirer.js/compare/%40inquirer%2Feditor%407.0.1...%40inquirer%2Feditor%407.0.2) (2026-12-21)

### Bug Fixes

- **@inquirer/editor:** don't resume a closed readline after the editor exits ([#2562](https://github.com/SBoudrias/Inquirer.js/issues/2562)) ([43dc3b4](https://github.com/SBoudrias/Inquirer.js/commit/43dc3b4a70dd5ad8c850d6d73eb2d2a47e5c2d47))

## [7.0.1](https://github.com/SBoudrias/Inquirer.js/compare/%40inquirer%2Feditor%407.0.0...%40inquirer%2Feditor%407.0.1) (2026-12-17)

**Note:** Version bump only for package @inquirer/editor

# [7.0.0](https://github.com/SBoudrias/Inquirer.js/compare/%40inquirer%2Feditor%406.0.0...%40inquirer%2Feditor%407.0.0) (2026-12-13)

### Features

- **@inquirer/core:** add theme.style.statusLine to compose the main line from named parts ([#2524](https://github.com/SBoudrias/Inquirer.js/issues/2524)) ([e22e004](https://github.com/SBoudrias/Inquirer.js/commit/e22e0041d2b9d0f48b1795fa94541ceec483132c))
- **@inquirer/editor:** render the help tip on the second line ([#2526](https://github.com/SBoudrias/Inquirer.js/issues/2526)) ([9416b6c](https://github.com/SBoudrias/Inquirer.js/commit/9416b6cfa8675c1ed9b76e5715f0e30cfd8fbf4e))

### Performance Improvements

- **@inquirer/core:** avoid redundant theme merging in makeTheme and usePrefix ([#2500](https://github.com/SBoudrias/Inquirer.js/issues/2500)) ([fecf229](https://github.com/SBoudrias/Inquirer.js/commit/fecf229b18ce652d92ae8f8830ece82d55bf6282))

# [6.0.0](https://github.com/SBoudrias/Inquirer.js/compare/%40inquirer%2Feditor%405.5.1...%40inquirer%2Feditor%406.0.0) (2026-12-06)

- chore!: drop Node.js 20 support (#2450) ([f85df48](https://github.com/SBoudrias/Inquirer.js/commit/f85df484211f68124285d5a4bfb69b2eea95a118)), closes [#2450](https://github.com/SBoudrias/Inquirer.js/issues/2450) [#2370](https://github.com/SBoudrias/Inquirer.js/issues/2370) [#2449](https://github.com/SBoudrias/Inquirer.js/issues/2449) [#2164](https://github.com/SBoudrias/Inquirer.js/issues/2164) [#2431](https://github.com/SBoudrias/Inquirer.js/issues/2431)

### BREAKING CHANGES

- engines.node is now ^22.22.2 || ^24.15.0 || >=26.0.0
  across all workspaces, dropping support for Node.js 20 and for 22.x/23.x
  versions below those lines.

## [5.5.1](https://github.com/SBoudrias/Inquirer.js/compare/%40inquirer%2Feditor%405.5.0...%40inquirer%2Feditor%405.5.1) (2026-12-05)

**Note:** Version bump only for package @inquirer/editor

# [5.5.0](https://github.com/SBoudrias/Inquirer.js/compare/%40inquirer%2Feditor%405.4.0...%40inquirer%2Feditor%405.5.0) (2026-11-21)

### Bug Fixes

- **@inquirer/editor:** don't resume the closed readline after EOF ([#2440](https://github.com/SBoudrias/Inquirer.js/issues/2440)) ([ac9e2b2](https://github.com/SBoudrias/Inquirer.js/commit/ac9e2b28ed254d76588afa495e3ae21cf488568a))
- **@inquirer/editor:** keep user edits when validate throws ([#2441](https://github.com/SBoudrias/Inquirer.js/issues/2441)) ([d215dd7](https://github.com/SBoudrias/Inquirer.js/commit/d215dd75772d1cc4e7fe0260f87d9b0630a155dd))

### Features

- **@inquirer/i18n:** localize the editor validation error ([#2444](https://github.com/SBoudrias/Inquirer.js/issues/2444)) ([3c371d2](https://github.com/SBoudrias/Inquirer.js/commit/3c371d227b6e397f69ac807945ae43aef9f5b390))

### Reverts

- restore Node.js 20 support until the next major ([#2449](https://github.com/SBoudrias/Inquirer.js/issues/2449)) ([6e24763](https://github.com/SBoudrias/Inquirer.js/commit/6e247637d13f019d5681c82d45f2ad81cd272815)), closes [#2370](https://github.com/SBoudrias/Inquirer.js/issues/2370) [#2164](https://github.com/SBoudrias/Inquirer.js/issues/2164) [#2370](https://github.com/SBoudrias/Inquirer.js/issues/2370) [#2431](https://github.com/SBoudrias/Inquirer.js/issues/2431)
