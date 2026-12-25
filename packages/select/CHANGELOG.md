# Change Log

All notable changes to this project will be documented in this file.
See [Conventional Commits](https://conventionalcommits.org) for commit guidelines.

# [7.1.0](https://github.com/SBoudrias/Inquirer.js/compare/%40inquirer%2Fselect%407.0.2...%40inquirer%2Fselect%407.1.0) (2026-12-25)

### Features

- loop changes ([#2539](https://github.com/SBoudrias/Inquirer.js/issues/2539)) ([f6a1ca5](https://github.com/SBoudrias/Inquirer.js/commit/f6a1ca538532f3baf92e0e1aae1466afc032e65d))

## [7.0.2](https://github.com/SBoudrias/Inquirer.js/compare/%40inquirer%2Fselect%407.0.1...%40inquirer%2Fselect%407.0.2) (2026-12-21)

**Note:** Version bump only for package @inquirer/select

## [7.0.1](https://github.com/SBoudrias/Inquirer.js/compare/%40inquirer%2Fselect%407.0.0...%40inquirer%2Fselect%407.0.1) (2026-12-17)

**Note:** Version bump only for package @inquirer/select

# [7.0.0](https://github.com/SBoudrias/Inquirer.js/compare/%40inquirer%2Fselect%406.0.0...%40inquirer%2Fselect%407.0.0) (2026-12-13)

### Features

- **@inquirer/core:** add theme.style.statusLine to compose the main line from named parts ([#2524](https://github.com/SBoudrias/Inquirer.js/issues/2524)) ([e22e004](https://github.com/SBoudrias/Inquirer.js/commit/e22e0041d2b9d0f48b1795fa94541ceec483132c))

### Performance Improvements

- **@inquirer/core:** avoid redundant theme merging in makeTheme and usePrefix ([#2500](https://github.com/SBoudrias/Inquirer.js/issues/2500)) ([fecf229](https://github.com/SBoudrias/Inquirer.js/commit/fecf229b18ce652d92ae8f8830ece82d55bf6282))

# [6.0.0](https://github.com/SBoudrias/Inquirer.js/compare/%40inquirer%2Fselect%405.3.2...%40inquirer%2Fselect%406.0.0) (2026-12-06)

- chore!: drop Node.js 20 support (#2450) ([f85df48](https://github.com/SBoudrias/Inquirer.js/commit/f85df484211f68124285d5a4bfb69b2eea95a118)), closes [#2450](https://github.com/SBoudrias/Inquirer.js/issues/2450) [#2370](https://github.com/SBoudrias/Inquirer.js/issues/2370) [#2449](https://github.com/SBoudrias/Inquirer.js/issues/2449) [#2164](https://github.com/SBoudrias/Inquirer.js/issues/2164) [#2431](https://github.com/SBoudrias/Inquirer.js/issues/2431)

### BREAKING CHANGES

- engines.node is now ^22.22.2 || ^24.15.0 || >=26.0.0
  across all workspaces, dropping support for Node.js 20 and for 22.x/23.x
  versions below those lines.

## [5.3.2](https://github.com/SBoudrias/Inquirer.js/compare/%40inquirer%2Fselect%405.3.1...%40inquirer%2Fselect%405.3.2) (2026-12-05)

### Bug Fixes

- **@inquirer/select:** clear stray keys under vim keybindings ([#2474](https://github.com/SBoudrias/Inquirer.js/issues/2474)) ([b2a474c](https://github.com/SBoudrias/Inquirer.js/commit/b2a474c0b70286e3793442c50599fc3891372697))
- **@inquirer/select:** keep the cursor in place on keys that type nothing ([#2467](https://github.com/SBoudrias/Inquirer.js/issues/2467)) ([3edd929](https://github.com/SBoudrias/Inquirer.js/commit/3edd929f30c3d4b1f53032d35e617bf851f45789))

## [5.3.1](https://github.com/SBoudrias/Inquirer.js/compare/%40inquirer%2Fselect%405.3.0...%40inquirer%2Fselect%405.3.1) (2026-11-21)

### Bug Fixes

- **@inquirer/testing:** emit each typed keypress once and deliver special keys to readline ([#2447](https://github.com/SBoudrias/Inquirer.js/issues/2447)) ([bd24091](https://github.com/SBoudrias/Inquirer.js/commit/bd24091e2a4b0d347d6ffefdc8d6ed0454b68a70))

### Reverts

- restore Node.js 20 support until the next major ([#2449](https://github.com/SBoudrias/Inquirer.js/issues/2449)) ([6e24763](https://github.com/SBoudrias/Inquirer.js/commit/6e247637d13f019d5681c82d45f2ad81cd272815)), closes [#2370](https://github.com/SBoudrias/Inquirer.js/issues/2370) [#2164](https://github.com/SBoudrias/Inquirer.js/issues/2164) [#2370](https://github.com/SBoudrias/Inquirer.js/issues/2370) [#2431](https://github.com/SBoudrias/Inquirer.js/issues/2431)
