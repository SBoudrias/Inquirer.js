# Change Log

All notable changes to this project will be documented in this file.
See [Conventional Commits](https://conventionalcommits.org) for commit guidelines.

## [5.0.1](https://github.com/SBoudrias/Inquirer.js/compare/%40inquirer%2Fexternal-editor%405.0.0...%40inquirer%2Fexternal-editor%405.0.1) (2026-12-25)

**Note:** Version bump only for package @inquirer/external-editor

# [5.0.0](https://github.com/SBoudrias/Inquirer.js/compare/%40inquirer%2Fexternal-editor%404.0.1...%40inquirer%2Fexternal-editor%405.0.0) (2026-12-17)

- fix(@inquirer/external-editor)!: require UTF-8 with a clear error for other encodings (#2543) ([552aa46](https://github.com/SBoudrias/Inquirer.js/commit/552aa469c1f60455a132e15b9f3edace6d0b8623)), closes [#2543](https://github.com/SBoudrias/Inquirer.js/issues/2543)

### Bug Fixes

- **@inquirer/external-editor:** decode well-formed UTF-8 as UTF-8 ([#2540](https://github.com/SBoudrias/Inquirer.js/issues/2540)) ([96f0d64](https://github.com/SBoudrias/Inquirer.js/commit/96f0d643196ef51cbaec340a8fd1664f2d1a5537))

### Performance Improvements

- **@inquirer/external-editor:** skip charset detection for ASCII files ([#2541](https://github.com/SBoudrias/Inquirer.js/issues/2541)) ([7ac370a](https://github.com/SBoudrias/Inquirer.js/commit/7ac370a7c43ed537c061d92ee0ca1a3798f45433))

### BREAKING CHANGES

- files saved by the editor in a non-UTF-8 encoding now
  fail with InvalidUtf8Error instead of being silently decoded. Configure
  the editor to save UTF-8 (e.g. vim's default, VS Code's files.encoding).

  - fix(@inquirer/external-editor): decode BOM-marked UTF-16 files

  A file starting with a UTF-16 byte-order mark states its encoding
  unambiguously, so it is decoded as UTF-16 through Node's built-in
  TextDecoder before the UTF-8 path. A UTF-32 BOM gets the same clear
  InvalidUtf8Error as other non-UTF-8 content: Node has no built-in
  UTF-32 decoder, and decoding those bytes as UTF-16 would be mojibake.

  Also drops tests pinning incidental behavior (BOM-less UTF-16
  rejection) in favor of tests for the intended behavior: UTF-8 decodes,
  BOM-marked UTF-16 decodes, other non-UTF-8 content errors clearly.

  - docs(@inquirer/external-editor): frame UTF-16 support as best effort

  UTF-8 is the contract; BOM-marked UTF-16 decoding is help, not a
  promised part of it.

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
