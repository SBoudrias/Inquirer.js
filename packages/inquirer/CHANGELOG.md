# Change Log

All notable changes to this project will be documented in this file.
See [Conventional Commits](https://conventionalcommits.org) for commit guidelines.

## [16.0.2](https://github.com/SBoudrias/Inquirer.js/compare/inquirer%4016.0.1...inquirer%4016.0.2) (2026-12-21)

### Bug Fixes

- **inquirer:** abort while waiting for observable questions ([#2564](https://github.com/SBoudrias/Inquirer.js/issues/2564)) ([3928beb](https://github.com/SBoudrias/Inquirer.js/commit/3928beb77ffe63871d4b626824d15c865427798b))

## [16.0.1](https://github.com/SBoudrias/Inquirer.js/compare/inquirer%4016.0.0...inquirer%4016.0.1) (2026-12-17)

### Bug Fixes

- **inquirer:** stringify the names of primitive choices ([#2556](https://github.com/SBoudrias/Inquirer.js/issues/2556)) ([6ff71da](https://github.com/SBoudrias/Inquirer.js/commit/6ff71da10fadcc4a567a0d078f5826fb5b6b3728))

## [16.0.0](https://github.com/SBoudrias/Inquirer.js/compare/inquirer%4015.0.0...inquirer%4015.0.1) (2026-12-13)

### Bug Fixes

- **inquirer:** clean up listeners on sync prompt errors and observable completion ([#2508](https://github.com/SBoudrias/Inquirer.js/issues/2508)) ([1b336e1](https://github.com/SBoudrias/Inquirer.js/commit/1b336e1952ddcc2bbce4c37c978fbcd88874e951))

# [15.0.0](https://github.com/SBoudrias/Inquirer.js/compare/inquirer%4014.3.2...inquirer%4015.0.0) (2026-12-06)

- chore!: drop Node.js 20 support (#2450) ([f85df48](https://github.com/SBoudrias/Inquirer.js/commit/f85df484211f68124285d5a4bfb69b2eea95a118)), closes [#2450](https://github.com/SBoudrias/Inquirer.js/issues/2450) [#2370](https://github.com/SBoudrias/Inquirer.js/issues/2370) [#2449](https://github.com/SBoudrias/Inquirer.js/issues/2449) [#2164](https://github.com/SBoudrias/Inquirer.js/issues/2164) [#2431](https://github.com/SBoudrias/Inquirer.js/issues/2431)

### BREAKING CHANGES

- engines.node is now ^22.22.2 || ^24.15.0 || >=26.0.0
  across all workspaces, dropping support for Node.js 20 and for 22.x/23.x
  versions below those lines.

## [14.3.2](https://github.com/SBoudrias/Inquirer.js/compare/inquirer%4014.3.1...inquirer%4014.3.2) (2026-12-05)

**Note:** Version bump only for package inquirer

## [14.3.1](https://github.com/SBoudrias/Inquirer.js/compare/inquirer%4014.3.0...inquirer%4014.3.1) (2026-11-21)

### Bug Fixes

- **@inquirer/input:** keep pattern validation repeatable ([#2419](https://github.com/SBoudrias/Inquirer.js/issues/2419)) ([cde8204](https://github.com/SBoudrias/Inquirer.js/commit/cde8204bab43fe9600cc92cb1cbecd7aced022b8))
- adopt @sindresorhus/tsconfig 9 (exactOptionalPropertyTypes) ([#2407](https://github.com/SBoudrias/Inquirer.js/issues/2407)) ([11e7471](https://github.com/SBoudrias/Inquirer.js/commit/11e7471f6b601274e489556de4f92f034a82fd82))

### Reverts

- restore Node.js 20 support until the next major ([#2449](https://github.com/SBoudrias/Inquirer.js/issues/2449)) ([6e24763](https://github.com/SBoudrias/Inquirer.js/commit/6e247637d13f019d5681c82d45f2ad81cd272815)), closes [#2370](https://github.com/SBoudrias/Inquirer.js/issues/2370) [#2164](https://github.com/SBoudrias/Inquirer.js/issues/2164) [#2370](https://github.com/SBoudrias/Inquirer.js/issues/2370) [#2431](https://github.com/SBoudrias/Inquirer.js/issues/2431)
