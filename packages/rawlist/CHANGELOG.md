# Change Log

All notable changes to this project will be documented in this file.
See [Conventional Commits](https://conventionalcommits.org) for commit guidelines.

## [7.0.3](https://github.com/SBoudrias/Inquirer.js/compare/%40inquirer%2Frawlist%407.0.2...%40inquirer%2Frawlist%407.0.3) (2026-12-25)

### Bug Fixes

- **@inquirer/rawlist:** clear the error when picking a choice with the arrow keys ([#2576](https://github.com/SBoudrias/Inquirer.js/issues/2576)) ([027d69c](https://github.com/SBoudrias/Inquirer.js/commit/027d69cb66cc79070c53f9d013b50f68e99de67f))

## [7.0.2](https://github.com/SBoudrias/Inquirer.js/compare/%40inquirer%2Frawlist%407.0.1...%40inquirer%2Frawlist%407.0.2) (2026-12-21)

**Note:** Version bump only for package @inquirer/rawlist

## [7.0.1](https://github.com/SBoudrias/Inquirer.js/compare/%40inquirer%2Frawlist%407.0.0...%40inquirer%2Frawlist%407.0.1) (2026-12-17)

**Note:** Version bump only for package @inquirer/rawlist

# [7.0.0](https://github.com/SBoudrias/Inquirer.js/compare/%40inquirer%2Frawlist%406.0.0...%40inquirer%2Frawlist%407.0.0) (2026-12-13)

### Bug Fixes

- **@inquirer/rawlist:** throw when every choice is disabled ([#2494](https://github.com/SBoudrias/Inquirer.js/issues/2494)) ([5845792](https://github.com/SBoudrias/Inquirer.js/commit/58457928eaf8aaaea48ae52d681d796de51e3402))

### Features

- **@inquirer/core:** add theme.style.statusLine to compose the main line from named parts ([#2524](https://github.com/SBoudrias/Inquirer.js/issues/2524)) ([e22e004](https://github.com/SBoudrias/Inquirer.js/commit/e22e0041d2b9d0f48b1795fa94541ceec483132c))

### Performance Improvements

- **@inquirer/core:** avoid redundant theme merging in makeTheme and usePrefix ([#2500](https://github.com/SBoudrias/Inquirer.js/issues/2500)) ([fecf229](https://github.com/SBoudrias/Inquirer.js/commit/fecf229b18ce652d92ae8f8830ece82d55bf6282))

# [6.0.0](https://github.com/SBoudrias/Inquirer.js/compare/%40inquirer%2Frawlist%405.4.2...%40inquirer%2Frawlist%406.0.0) (2026-12-06)

- chore!: drop Node.js 20 support (#2450) ([f85df48](https://github.com/SBoudrias/Inquirer.js/commit/f85df484211f68124285d5a4bfb69b2eea95a118)), closes [#2450](https://github.com/SBoudrias/Inquirer.js/issues/2450) [#2370](https://github.com/SBoudrias/Inquirer.js/issues/2370) [#2449](https://github.com/SBoudrias/Inquirer.js/issues/2449) [#2164](https://github.com/SBoudrias/Inquirer.js/issues/2164) [#2431](https://github.com/SBoudrias/Inquirer.js/issues/2431)

### Features

- **@inquirer/rawlist:** support disabled choices ([#2491](https://github.com/SBoudrias/Inquirer.js/issues/2491)) ([acaa333](https://github.com/SBoudrias/Inquirer.js/commit/acaa33397f7a7a68321bc871e7023dbad1cadcab))

### BREAKING CHANGES

- engines.node is now ^22.22.2 || ^24.15.0 || >=26.0.0
  across all workspaces, dropping support for Node.js 20 and for 22.x/23.x
  versions below those lines.

## [5.4.2](https://github.com/SBoudrias/Inquirer.js/compare/%40inquirer%2Frawlist%405.4.1...%40inquirer%2Frawlist%405.4.2) (2026-12-05)

### Bug Fixes

- **@inquirer/rawlist:** name rawlist in its no-choices error ([#2490](https://github.com/SBoudrias/Inquirer.js/issues/2490)) ([0e7deb1](https://github.com/SBoudrias/Inquirer.js/commit/0e7deb1ec674005ed22fd7a40e0c6d3b67bed3d7))

## [5.4.1](https://github.com/SBoudrias/Inquirer.js/compare/%40inquirer%2Frawlist%405.4.0...%40inquirer%2Frawlist%405.4.1) (2026-11-21)

### Bug Fixes

- **@inquirer/rawlist:** keep rejected input editable ([#2443](https://github.com/SBoudrias/Inquirer.js/issues/2443)) ([2e5cb5f](https://github.com/SBoudrias/Inquirer.js/commit/2e5cb5f3b93d499531e92f47a7ed3626a7397fe7))
- **@inquirer/rawlist:** preselect an explicit null default ([#2429](https://github.com/SBoudrias/Inquirer.js/issues/2429)) ([7797a3d](https://github.com/SBoudrias/Inquirer.js/commit/7797a3d06e8e16bccb73ec72670f89836cb4f1f6))
- adopt @sindresorhus/tsconfig 9 (exactOptionalPropertyTypes) ([#2407](https://github.com/SBoudrias/Inquirer.js/issues/2407)) ([11e7471](https://github.com/SBoudrias/Inquirer.js/commit/11e7471f6b601274e489556de4f92f034a82fd82))
- keep the readline line in sync with displayed prompt values ([#2448](https://github.com/SBoudrias/Inquirer.js/issues/2448)) ([ba08e1d](https://github.com/SBoudrias/Inquirer.js/commit/ba08e1d3f4631b928f25c30a03498790c67da221))

### Reverts

- restore Node.js 20 support until the next major ([#2449](https://github.com/SBoudrias/Inquirer.js/issues/2449)) ([6e24763](https://github.com/SBoudrias/Inquirer.js/commit/6e247637d13f019d5681c82d45f2ad81cd272815)), closes [#2370](https://github.com/SBoudrias/Inquirer.js/issues/2370) [#2164](https://github.com/SBoudrias/Inquirer.js/issues/2164) [#2370](https://github.com/SBoudrias/Inquirer.js/issues/2370) [#2431](https://github.com/SBoudrias/Inquirer.js/issues/2431)
