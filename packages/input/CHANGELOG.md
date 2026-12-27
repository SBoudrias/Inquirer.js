# Change Log

All notable changes to this project will be documented in this file.
See [Conventional Commits](https://conventionalcommits.org) for commit guidelines.

## [7.0.3](https://github.com/SBoudrias/Inquirer.js/compare/%40inquirer%2Finput%407.0.2...%40inquirer%2Finput%407.0.3) (2026-12-25)

### Bug Fixes

- clear the error when tab fills in an answer ([#2574](https://github.com/SBoudrias/Inquirer.js/issues/2574)) ([0ba1f58](https://github.com/SBoudrias/Inquirer.js/commit/0ba1f58cca074e89b8402203ced0e4d2b3c60ef3))
- ignore tab on non-empty values in input and number ([#2602](https://github.com/SBoudrias/Inquirer.js/issues/2602)) ([0a20ab0](https://github.com/SBoudrias/Inquirer.js/commit/0a20ab0969b38501b016683f0f59ceca8b2b64b8))

### Performance Improvements

- **@inquirer/core:** paint once per paste instead of once per character ([#2572](https://github.com/SBoudrias/Inquirer.js/issues/2572)) ([ff4321a](https://github.com/SBoudrias/Inquirer.js/commit/ff4321ad6ac3987399482738181155bfdf714609))

## [7.0.2](https://github.com/SBoudrias/Inquirer.js/compare/%40inquirer%2Finput%407.0.1...%40inquirer%2Finput%407.0.2) (2026-12-21)

### Bug Fixes

- **@inquirer/core:** keep typed trailing spaces on the prompt line ([#2566](https://github.com/SBoudrias/Inquirer.js/issues/2566)) ([0b5845b](https://github.com/SBoudrias/Inquirer.js/commit/0b5845bff7239729acde8b63ccd3dd8ca3c31521))

## [7.0.1](https://github.com/SBoudrias/Inquirer.js/compare/%40inquirer%2Finput%407.0.0...%40inquirer%2Finput%407.0.1) (2026-12-17)

**Note:** Version bump only for package @inquirer/input

# [7.0.0](https://github.com/SBoudrias/Inquirer.js/compare/%40inquirer%2Finput%406.0.0...%40inquirer%2Finput%407.0.0) (2026-12-13)

### Features

- **@inquirer/core:** add keepKeypressBuffer context option ([#2525](https://github.com/SBoudrias/Inquirer.js/issues/2525)) ([8a12644](https://github.com/SBoudrias/Inquirer.js/commit/8a126443a1abdb41821b6374f4b97a12ae1388e4))
- **@inquirer/core:** add theme.style.statusLine to compose the main line from named parts ([#2524](https://github.com/SBoudrias/Inquirer.js/issues/2524)) ([e22e004](https://github.com/SBoudrias/Inquirer.js/commit/e22e0041d2b9d0f48b1795fa94541ceec483132c))

### Performance Improvements

- **@inquirer/core:** avoid redundant theme merging in makeTheme and usePrefix ([#2500](https://github.com/SBoudrias/Inquirer.js/issues/2500)) ([fecf229](https://github.com/SBoudrias/Inquirer.js/commit/fecf229b18ce652d92ae8f8830ece82d55bf6282))

# [6.0.0](https://github.com/SBoudrias/Inquirer.js/compare/%40inquirer%2Finput%405.2.2...%40inquirer%2Finput%406.0.0) (2026-12-06)

- chore!: drop Node.js 20 support (#2450) ([f85df48](https://github.com/SBoudrias/Inquirer.js/commit/f85df484211f68124285d5a4bfb69b2eea95a118)), closes [#2450](https://github.com/SBoudrias/Inquirer.js/issues/2450) [#2370](https://github.com/SBoudrias/Inquirer.js/issues/2370) [#2449](https://github.com/SBoudrias/Inquirer.js/issues/2449) [#2164](https://github.com/SBoudrias/Inquirer.js/issues/2164) [#2431](https://github.com/SBoudrias/Inquirer.js/issues/2431)

### BREAKING CHANGES

- engines.node is now ^22.22.2 || ^24.15.0 || >=26.0.0
  across all workspaces, dropping support for Node.js 20 and for 22.x/23.x
  versions below those lines.

## [5.2.2](https://github.com/SBoudrias/Inquirer.js/compare/%40inquirer%2Finput%405.2.1...%40inquirer%2Finput%405.2.2) (2026-12-05)

### Bug Fixes

- **@inquirer/core:** reject the prompt when a useKeypress handler throws ([#2486](https://github.com/SBoudrias/Inquirer.js/issues/2486)) ([b9b7024](https://github.com/SBoudrias/Inquirer.js/commit/b9b70248ca428eb7f69298b7715483d8faedaa42))
- **@inquirer/input:** stop submitting an erased editable default ([#2475](https://github.com/SBoudrias/Inquirer.js/issues/2475)) ([b23d64d](https://github.com/SBoudrias/Inquirer.js/commit/b23d64d308a7afea3e071ec1236ed428d2b73151))

## [5.2.1](https://github.com/SBoudrias/Inquirer.js/compare/%40inquirer%2Finput%405.2.0...%40inquirer%2Finput%405.2.1) (2026-11-21)

### Bug Fixes

- **@inquirer/core:** count terminal rows after wrapping ([#2438](https://github.com/SBoudrias/Inquirer.js/issues/2438)) ([51a7e9e](https://github.com/SBoudrias/Inquirer.js/commit/51a7e9e4c5b8446fc9e62784b2ac348153fafc8e))
- **@inquirer/core:** reject pending prompts on terminal EOF ([#2428](https://github.com/SBoudrias/Inquirer.js/issues/2428)) ([de32bdf](https://github.com/SBoudrias/Inquirer.js/commit/de32bdf9e2aa403995f7a370ece27f4981b1242a))
- **@inquirer/input:** drop keys typed while validation is pending ([#2412](https://github.com/SBoudrias/Inquirer.js/issues/2412)) ([667fe1b](https://github.com/SBoudrias/Inquirer.js/commit/667fe1bed81d9a0cb20f62276f6e3542e6677d37))
- **@inquirer/input:** keep pattern validation repeatable ([#2419](https://github.com/SBoudrias/Inquirer.js/issues/2419)) ([cde8204](https://github.com/SBoudrias/Inquirer.js/commit/cde8204bab43fe9600cc92cb1cbecd7aced022b8))
- **@inquirer/testing:** emit each typed keypress once and deliver special keys to readline ([#2447](https://github.com/SBoudrias/Inquirer.js/issues/2447)) ([bd24091](https://github.com/SBoudrias/Inquirer.js/commit/bd24091e2a4b0d347d6ffefdc8d6ed0454b68a70))
- keep the readline line in sync with displayed prompt values ([#2448](https://github.com/SBoudrias/Inquirer.js/issues/2448)) ([ba08e1d](https://github.com/SBoudrias/Inquirer.js/commit/ba08e1d3f4631b928f25c30a03498790c67da221))

### Reverts

- restore Node.js 20 support until the next major ([#2449](https://github.com/SBoudrias/Inquirer.js/issues/2449)) ([6e24763](https://github.com/SBoudrias/Inquirer.js/commit/6e247637d13f019d5681c82d45f2ad81cd272815)), closes [#2370](https://github.com/SBoudrias/Inquirer.js/issues/2370) [#2164](https://github.com/SBoudrias/Inquirer.js/issues/2164) [#2370](https://github.com/SBoudrias/Inquirer.js/issues/2370) [#2431](https://github.com/SBoudrias/Inquirer.js/issues/2431)
