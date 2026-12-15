# Change Log

All notable changes to this project will be documented in this file.
See [Conventional Commits](https://conventionalcommits.org) for commit guidelines.

## [4.0.1](https://github.com/SBoudrias/Inquirer.js/compare/%40inquirer%2Fexternal-editor%404.0.0...%40inquirer%2Fexternal-editor%404.0.1) (2026-12-13)

### Bug Fixes

- **@inquirer/external-editor:** keep quoted editor arguments together ([#2510](https://github.com/SBoudrias/Inquirer.js/issues/2510)) ([9eb5047](https://github.com/SBoudrias/Inquirer.js/commit/9eb504711ab3054ca5653dac128d2df76007df8e))
- **@inquirer/external-editor:** reject on temp file creation failure ([#2522](https://github.com/SBoudrias/Inquirer.js/issues/2522)) ([a440b28](https://github.com/SBoudrias/Inquirer.js/commit/a440b287f68d291fe019ecd5edb8381c73629fe7))

### Performance Improvements

- defer Intl.Segmenter, external-editor codecs, and i18n Intl fallback ([#2509](https://github.com/SBoudrias/Inquirer.js/issues/2509)) ([711f618](https://github.com/SBoudrias/Inquirer.js/commit/711f618c6152a1abe949b26a4e1142fd26452bd5))

# [4.0.0](https://github.com/SBoudrias/Inquirer.js/compare/%40inquirer%2Fexternal-editor%403.1.2...%40inquirer%2Fexternal-editor%404.0.0) (2026-12-06)

- chore!: drop Node.js 20 support (#2450) ([f85df48](https://github.com/SBoudrias/Inquirer.js/commit/f85df484211f68124285d5a4bfb69b2eea95a118)), closes [#2450](https://github.com/SBoudrias/Inquirer.js/issues/2450) [#2370](https://github.com/SBoudrias/Inquirer.js/issues/2370) [#2449](https://github.com/SBoudrias/Inquirer.js/issues/2449) [#2164](https://github.com/SBoudrias/Inquirer.js/issues/2164) [#2431](https://github.com/SBoudrias/Inquirer.js/issues/2431)

### BREAKING CHANGES

- engines.node is now ^22.22.2 || ^24.15.0 || >=26.0.0
  across all workspaces, dropping support for Node.js 20 and for 22.x/23.x
  versions below those lines.

## [3.1.2](https://github.com/SBoudrias/Inquirer.js/compare/%40inquirer%2Fexternal-editor%403.1.1...%40inquirer%2Fexternal-editor%403.1.2) (2026-12-05)

**Note:** Version bump only for package @inquirer/external-editor

## [3.1.1](https://github.com/SBoudrias/Inquirer.js/compare/%40inquirer%2Fexternal-editor%403.1.0...%40inquirer%2Fexternal-editor%403.1.1) (2026-11-21)

### Reverts

- restore Node.js 20 support until the next major ([#2449](https://github.com/SBoudrias/Inquirer.js/issues/2449)) ([6e24763](https://github.com/SBoudrias/Inquirer.js/commit/6e247637d13f019d5681c82d45f2ad81cd272815)), closes [#2370](https://github.com/SBoudrias/Inquirer.js/issues/2370) [#2164](https://github.com/SBoudrias/Inquirer.js/issues/2164) [#2370](https://github.com/SBoudrias/Inquirer.js/issues/2370) [#2431](https://github.com/SBoudrias/Inquirer.js/issues/2431)
