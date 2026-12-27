# Change Log

All notable changes to this project will be documented in this file.
See [Conventional Commits](https://conventionalcommits.org) for commit guidelines.

# [7.1.0](https://github.com/SBoudrias/Inquirer.js/compare/%40inquirer%2Fcheckbox%407.0.2...%40inquirer%2Fcheckbox%407.1.0) (2026-12-25)

### Features

- loop changes ([#2539](https://github.com/SBoudrias/Inquirer.js/issues/2539)) ([f6a1ca5](https://github.com/SBoudrias/Inquirer.js/commit/f6a1ca538532f3baf92e0e1aae1466afc032e65d))

## [7.0.2](https://github.com/SBoudrias/Inquirer.js/compare/%40inquirer%2Fcheckbox%407.0.1...%40inquirer%2Fcheckbox%407.0.2) (2026-12-21)

**Note:** Version bump only for package @inquirer/checkbox

## [7.0.1](https://github.com/SBoudrias/Inquirer.js/compare/%40inquirer%2Fcheckbox%407.0.0...%40inquirer%2Fcheckbox%407.0.1) (2026-12-17)

**Note:** Version bump only for package @inquirer/checkbox

# [7.0.0](https://github.com/SBoudrias/Inquirer.js/compare/%40inquirer%2Fcheckbox%406.0.0...%40inquirer%2Fcheckbox%407.0.0) (2026-12-13)

### Bug Fixes

- **@inquirer/checkbox:** clear readline line buffer on keypress ([#2507](https://github.com/SBoudrias/Inquirer.js/issues/2507)) ([6af6463](https://github.com/SBoudrias/Inquirer.js/commit/6af64632ff6cb2e94aa9334f7e14fa01695ba6b0))

### Features

- **@inquirer/core:** add theme.style.statusLine to compose the main line from named parts ([#2524](https://github.com/SBoudrias/Inquirer.js/issues/2524)) ([e22e004](https://github.com/SBoudrias/Inquirer.js/commit/e22e0041d2b9d0f48b1795fa94541ceec483132c))

### Performance Improvements

- **@inquirer/core:** avoid redundant theme merging in makeTheme and usePrefix ([#2500](https://github.com/SBoudrias/Inquirer.js/issues/2500)) ([fecf229](https://github.com/SBoudrias/Inquirer.js/commit/fecf229b18ce652d92ae8f8830ece82d55bf6282))

# [6.0.0](https://github.com/SBoudrias/Inquirer.js/compare/%40inquirer%2Fcheckbox%405.3.2...%40inquirer%2Fcheckbox%406.0.0) (2026-12-06)

- chore!: drop Node.js 20 support (#2450) ([f85df48](https://github.com/SBoudrias/Inquirer.js/commit/f85df484211f68124285d5a4bfb69b2eea95a118)), closes [#2450](https://github.com/SBoudrias/Inquirer.js/issues/2450) [#2370](https://github.com/SBoudrias/Inquirer.js/issues/2370) [#2449](https://github.com/SBoudrias/Inquirer.js/issues/2449) [#2164](https://github.com/SBoudrias/Inquirer.js/issues/2164) [#2431](https://github.com/SBoudrias/Inquirer.js/issues/2431)

### BREAKING CHANGES

- engines.node is now ^22.22.2 || ^24.15.0 || >=26.0.0
  across all workspaces, dropping support for Node.js 20 and for 22.x/23.x
  versions below those lines.

## [5.3.2](https://github.com/SBoudrias/Inquirer.js/compare/%40inquirer%2Fcheckbox%405.3.1...%40inquirer%2Fcheckbox%405.3.2) (2026-12-05)

**Note:** Version bump only for package @inquirer/checkbox

## [5.3.1](https://github.com/SBoudrias/Inquirer.js/compare/%40inquirer%2Fcheckbox%405.3.0...%40inquirer%2Fcheckbox%405.3.1) (2026-11-21)

### Bug Fixes

- **@inquirer/checkbox:** clear error message when toggling with all, invert, or number shortcuts ([#2437](https://github.com/SBoudrias/Inquirer.js/issues/2437)) ([6739ca7](https://github.com/SBoudrias/Inquirer.js/commit/6739ca79ed37c176decbfa4ce8e1a5b113c3f5a9))
- **@inquirer/checkbox:** mark the unused prefix option as deprecated ([#2411](https://github.com/SBoudrias/Inquirer.js/issues/2411)) ([0f0e9c3](https://github.com/SBoudrias/Inquirer.js/commit/0f0e9c38427871244cccf17511b672d480a1237e))
- **@inquirer/checkbox:** show disabled error when a number key lands on a disabled choice ([#2439](https://github.com/SBoudrias/Inquirer.js/issues/2439)) ([502ff13](https://github.com/SBoudrias/Inquirer.js/commit/502ff13b684e60ed430f8391a60ddfccb4c189ff))

### Reverts

- restore Node.js 20 support until the next major ([#2449](https://github.com/SBoudrias/Inquirer.js/issues/2449)) ([6e24763](https://github.com/SBoudrias/Inquirer.js/commit/6e247637d13f019d5681c82d45f2ad81cd272815)), closes [#2370](https://github.com/SBoudrias/Inquirer.js/issues/2370) [#2164](https://github.com/SBoudrias/Inquirer.js/issues/2164) [#2370](https://github.com/SBoudrias/Inquirer.js/issues/2370) [#2431](https://github.com/SBoudrias/Inquirer.js/issues/2431)
