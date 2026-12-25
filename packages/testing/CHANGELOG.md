# Change Log

All notable changes to this project will be documented in this file.
See [Conventional Commits](https://conventionalcommits.org) for commit guidelines.

## [4.0.5](https://github.com/SBoudrias/Inquirer.js/compare/%40inquirer%2Ftesting%404.0.4...%40inquirer%2Ftesting%404.0.5) (2026-12-25)

### Bug Fixes

- ignore tab on non-empty values in input and number ([#2602](https://github.com/SBoudrias/Inquirer.js/issues/2602)) ([0a20ab0](https://github.com/SBoudrias/Inquirer.js/commit/0a20ab0969b38501b016683f0f59ceca8b2b64b8))

## [4.0.4](https://github.com/SBoudrias/Inquirer.js/compare/%40inquirer%2Ftesting%404.0.3...%40inquirer%2Ftesting%404.0.4) (2026-12-21)

**Note:** Version bump only for package @inquirer/testing

## [4.0.3](https://github.com/SBoudrias/Inquirer.js/compare/%40inquirer%2Ftesting%404.0.2...%40inquirer%2Ftesting%404.0.3) (2026-12-17)

### Bug Fixes

- **@inquirer/testing:** skip mocking unresolvable optional prompt packages ([#2559](https://github.com/SBoudrias/Inquirer.js/issues/2559)) ([693887a](https://github.com/SBoudrias/Inquirer.js/commit/693887a78ac00cae401e77cbee6ead74fb425528))

## [4.0.2](https://github.com/SBoudrias/Inquirer.js/compare/%40inquirer%2Ftesting%404.0.1...%40inquirer%2Ftesting%404.0.2) (2026-12-17)

**Note:** Version bump only for package @inquirer/testing

## [4.0.1](https://github.com/SBoudrias/Inquirer.js/compare/%40inquirer%2Ftesting%404.0.0...%40inquirer%2Ftesting%404.0.1) (2026-12-13)

**Note:** Version bump only for package @inquirer/testing

# [4.0.0](https://github.com/SBoudrias/Inquirer.js/compare/%40inquirer%2Ftesting%403.4.2...%40inquirer%2Ftesting%404.0.0) (2026-12-06)

- chore!: drop Node.js 20 support (#2450) ([f85df48](https://github.com/SBoudrias/Inquirer.js/commit/f85df484211f68124285d5a4bfb69b2eea95a118)), closes [#2450](https://github.com/SBoudrias/Inquirer.js/issues/2450) [#2370](https://github.com/SBoudrias/Inquirer.js/issues/2370) [#2449](https://github.com/SBoudrias/Inquirer.js/issues/2449) [#2164](https://github.com/SBoudrias/Inquirer.js/issues/2164) [#2431](https://github.com/SBoudrias/Inquirer.js/issues/2431)

### BREAKING CHANGES

- engines.node is now ^22.22.2 || ^24.15.0 || >=26.0.0
  across all workspaces, dropping support for Node.js 20 and for 22.x/23.x
  versions below those lines.

## [3.4.2](https://github.com/SBoudrias/Inquirer.js/compare/%40inquirer%2Ftesting%403.4.1...%40inquirer%2Ftesting%403.4.2) (2026-12-05)

**Note:** Version bump only for package @inquirer/testing

## [3.4.1](https://github.com/SBoudrias/Inquirer.js/compare/%40inquirer%2Ftesting%403.4.0...%40inquirer%2Ftesting%403.4.1) (2026-11-21)

### Bug Fixes

- **@inquirer/testing:** emit each typed keypress once and deliver special keys to readline ([#2447](https://github.com/SBoudrias/Inquirer.js/issues/2447)) ([bd24091](https://github.com/SBoudrias/Inquirer.js/commit/bd24091e2a4b0d347d6ffefdc8d6ed0454b68a70))
- **@inquirer/testing:** preserve editing under TERM=dumb ([#2416](https://github.com/SBoudrias/Inquirer.js/issues/2416)) ([f586a0e](https://github.com/SBoudrias/Inquirer.js/commit/f586a0eaccc2e1a4a3ffb0b57c490065ff6e5c71))

### Reverts

- restore Node.js 20 support until the next major ([#2449](https://github.com/SBoudrias/Inquirer.js/issues/2449)) ([6e24763](https://github.com/SBoudrias/Inquirer.js/commit/6e247637d13f019d5681c82d45f2ad81cd272815)), closes [#2370](https://github.com/SBoudrias/Inquirer.js/issues/2370) [#2164](https://github.com/SBoudrias/Inquirer.js/issues/2164) [#2370](https://github.com/SBoudrias/Inquirer.js/issues/2370) [#2431](https://github.com/SBoudrias/Inquirer.js/issues/2431)
