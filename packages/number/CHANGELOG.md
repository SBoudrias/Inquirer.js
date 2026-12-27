# Change Log

All notable changes to this project will be documented in this file.
See [Conventional Commits](https://conventionalcommits.org) for commit guidelines.

## [6.0.3](https://github.com/SBoudrias/Inquirer.js/compare/%40inquirer%2Fnumber%406.0.2...%40inquirer%2Fnumber%406.0.3) (2026-12-25)

### Bug Fixes

- clear the error when tab fills in an answer ([#2574](https://github.com/SBoudrias/Inquirer.js/issues/2574)) ([0ba1f58](https://github.com/SBoudrias/Inquirer.js/commit/0ba1f58cca074e89b8402203ced0e4d2b3c60ef3))
- ignore tab on non-empty values in input and number ([#2602](https://github.com/SBoudrias/Inquirer.js/issues/2602)) ([0a20ab0](https://github.com/SBoudrias/Inquirer.js/commit/0a20ab0969b38501b016683f0f59ceca8b2b64b8))

## [6.0.2](https://github.com/SBoudrias/Inquirer.js/compare/%40inquirer%2Fnumber%406.0.1...%40inquirer%2Fnumber%406.0.2) (2026-12-21)

**Note:** Version bump only for package @inquirer/number

## [6.0.1](https://github.com/SBoudrias/Inquirer.js/compare/%40inquirer%2Fnumber%406.0.0...%40inquirer%2Fnumber%406.0.1) (2026-12-17)

**Note:** Version bump only for package @inquirer/number

# [6.0.0](https://github.com/SBoudrias/Inquirer.js/compare/%40inquirer%2Fnumber%405.0.0...%40inquirer%2Fnumber%406.0.0) (2026-12-13)

### Features

- **@inquirer/core:** add theme.style.statusLine to compose the main line from named parts ([#2524](https://github.com/SBoudrias/Inquirer.js/issues/2524)) ([e22e004](https://github.com/SBoudrias/Inquirer.js/commit/e22e0041d2b9d0f48b1795fa94541ceec483132c))

### Performance Improvements

- **@inquirer/core:** avoid redundant theme merging in makeTheme and usePrefix ([#2500](https://github.com/SBoudrias/Inquirer.js/issues/2500)) ([fecf229](https://github.com/SBoudrias/Inquirer.js/commit/fecf229b18ce652d92ae8f8830ece82d55bf6282))

# [5.0.0](https://github.com/SBoudrias/Inquirer.js/compare/%40inquirer%2Fnumber%404.3.2...%40inquirer%2Fnumber%405.0.0) (2026-12-06)

- chore!: drop Node.js 20 support (#2450) ([f85df48](https://github.com/SBoudrias/Inquirer.js/commit/f85df484211f68124285d5a4bfb69b2eea95a118)), closes [#2450](https://github.com/SBoudrias/Inquirer.js/issues/2450) [#2370](https://github.com/SBoudrias/Inquirer.js/issues/2370) [#2449](https://github.com/SBoudrias/Inquirer.js/issues/2449) [#2164](https://github.com/SBoudrias/Inquirer.js/issues/2164) [#2431](https://github.com/SBoudrias/Inquirer.js/issues/2431)

### BREAKING CHANGES

- engines.node is now ^22.22.2 || ^24.15.0 || >=26.0.0
  across all workspaces, dropping support for Node.js 20 and for 22.x/23.x
  versions below those lines.

## [4.3.2](https://github.com/SBoudrias/Inquirer.js/compare/%40inquirer%2Fnumber%404.3.1...%40inquirer%2Fnumber%404.3.2) (2026-12-05)

**Note:** Version bump only for package @inquirer/number

## [4.3.1](https://github.com/SBoudrias/Inquirer.js/compare/%40inquirer%2Fnumber%404.3.0...%40inquirer%2Fnumber%404.3.1) (2026-11-21)

### Bug Fixes

- discard pending input on number and password validation failure ([#2430](https://github.com/SBoudrias/Inquirer.js/issues/2430)) ([f92c826](https://github.com/SBoudrias/Inquirer.js/commit/f92c826f7b2763e450d256bc3199d8089604550b))
- keep the readline line in sync with displayed prompt values ([#2448](https://github.com/SBoudrias/Inquirer.js/issues/2448)) ([ba08e1d](https://github.com/SBoudrias/Inquirer.js/commit/ba08e1d3f4631b928f25c30a03498790c67da221))
- strict confirm keyword precedence and plain-decimal number parsing ([#2435](https://github.com/SBoudrias/Inquirer.js/issues/2435)) ([7fc5c8a](https://github.com/SBoudrias/Inquirer.js/commit/7fc5c8a38db0774e7d461c9f67202de9807389d3))

### Reverts

- restore Node.js 20 support until the next major ([#2449](https://github.com/SBoudrias/Inquirer.js/issues/2449)) ([6e24763](https://github.com/SBoudrias/Inquirer.js/commit/6e247637d13f019d5681c82d45f2ad81cd272815)), closes [#2370](https://github.com/SBoudrias/Inquirer.js/issues/2370) [#2164](https://github.com/SBoudrias/Inquirer.js/issues/2164) [#2370](https://github.com/SBoudrias/Inquirer.js/issues/2370) [#2431](https://github.com/SBoudrias/Inquirer.js/issues/2431)
