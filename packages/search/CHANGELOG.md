# Change Log

All notable changes to this project will be documented in this file.
See [Conventional Commits](https://conventionalcommits.org) for commit guidelines.

# [6.1.0](https://github.com/SBoudrias/Inquirer.js/compare/%40inquirer%2Fsearch%406.0.2...%40inquirer%2Fsearch%406.1.0) (2026-12-25)

### Bug Fixes

- **@inquirer/search:** keep the term on tab without a match ([#2601](https://github.com/SBoudrias/Inquirer.js/issues/2601)) ([c827698](https://github.com/SBoudrias/Inquirer.js/commit/c8276981fdf6bb9576610266126d04837f91ade5))
- **@inquirer/search:** reveal the selection after a validation error ([#2569](https://github.com/SBoudrias/Inquirer.js/issues/2569)) ([ea264f8](https://github.com/SBoudrias/Inquirer.js/commit/ea264f8a0747b6e847e085794f04a84c6f289740))

### Features

- loop changes ([#2539](https://github.com/SBoudrias/Inquirer.js/issues/2539)) ([f6a1ca5](https://github.com/SBoudrias/Inquirer.js/commit/f6a1ca538532f3baf92e0e1aae1466afc032e65d))

## [6.0.2](https://github.com/SBoudrias/Inquirer.js/compare/%40inquirer%2Fsearch%406.0.1...%40inquirer%2Fsearch%406.0.2) (2026-12-21)

### Bug Fixes

- **@inquirer/search:** clear readline line before restoring rejected query ([#2565](https://github.com/SBoudrias/Inquirer.js/issues/2565)) ([dc076c8](https://github.com/SBoudrias/Inquirer.js/commit/dc076c8d7ee65e210f75ec9e4f8eef8476d4c837))
- **@inquirer/search:** keep the query on Tab while results are pending ([#2563](https://github.com/SBoudrias/Inquirer.js/issues/2563)) ([86a61d6](https://github.com/SBoudrias/Inquirer.js/commit/86a61d6583bc697c7950ed20906314ebfa813fe4))

## [6.0.1](https://github.com/SBoudrias/Inquirer.js/compare/%40inquirer%2Fsearch%406.0.0...%40inquirer%2Fsearch%406.0.1) (2026-12-17)

### Bug Fixes

- **@inquirer/core:** refresh choice data when reusing an equal batch ([#2558](https://github.com/SBoudrias/Inquirer.js/issues/2558)) ([513be1f](https://github.com/SBoudrias/Inquirer.js/commit/513be1f2184ffd90e9c72eda581593a6bb662e99))

# [6.0.0](https://github.com/SBoudrias/Inquirer.js/compare/%40inquirer%2Fsearch%405.0.0...%40inquirer%2Fsearch%406.0.0) (2026-12-13)

### Features

- **@inquirer/core:** add theme.style.statusLine to compose the main line from named parts ([#2524](https://github.com/SBoudrias/Inquirer.js/issues/2524)) ([e22e004](https://github.com/SBoudrias/Inquirer.js/commit/e22e0041d2b9d0f48b1795fa94541ceec483132c))
- **@inquirer/core:** add useAsyncSource hook; rework search onto it ([4c8acfd](https://github.com/SBoudrias/Inquirer.js/commit/4c8acfd61bdd13fbe7d77da9ece008b469443f72))

### Performance Improvements

- **@inquirer/core:** avoid redundant theme merging in makeTheme and usePrefix ([#2500](https://github.com/SBoudrias/Inquirer.js/issues/2500)) ([fecf229](https://github.com/SBoudrias/Inquirer.js/commit/fecf229b18ce652d92ae8f8830ece82d55bf6282))
- **@inquirer/search:** avoid redundant renders and list rebuilds ([9213316](https://github.com/SBoudrias/Inquirer.js/commit/921331657e7f77326c69deaef32dc75412d17171))

# [5.0.0](https://github.com/SBoudrias/Inquirer.js/compare/%40inquirer%2Fsearch%404.4.2...%40inquirer%2Fsearch%405.0.0) (2026-12-06)

- chore!: drop Node.js 20 support (#2450) ([f85df48](https://github.com/SBoudrias/Inquirer.js/commit/f85df484211f68124285d5a4bfb69b2eea95a118)), closes [#2450](https://github.com/SBoudrias/Inquirer.js/issues/2450) [#2370](https://github.com/SBoudrias/Inquirer.js/issues/2370) [#2449](https://github.com/SBoudrias/Inquirer.js/issues/2449) [#2164](https://github.com/SBoudrias/Inquirer.js/issues/2164) [#2431](https://github.com/SBoudrias/Inquirer.js/issues/2431)

### BREAKING CHANGES

- engines.node is now ^22.22.2 || ^24.15.0 || >=26.0.0
  across all workspaces, dropping support for Node.js 20 and for 22.x/23.x
  versions below those lines.

## [4.4.2](https://github.com/SBoudrias/Inquirer.js/compare/%40inquirer%2Fsearch%404.4.1...%40inquirer%2Fsearch%404.4.2) (2026-12-05)

**Note:** Version bump only for package @inquirer/search

## [4.4.1](https://github.com/SBoudrias/Inquirer.js/compare/%40inquirer%2Fsearch%404.4.0...%40inquirer%2Fsearch%404.4.1) (2026-11-21)

### Bug Fixes

- **@inquirer/core:** paint state set by effects during a render flush ([#2445](https://github.com/SBoudrias/Inquirer.js/issues/2445)) ([c683e1f](https://github.com/SBoudrias/Inquirer.js/commit/c683e1f0ade4c150960d601ba37b391eb23a0584))
- **@inquirer/search:** preserve query after arrow navigation ([#2418](https://github.com/SBoudrias/Inquirer.js/issues/2418)) ([dda8515](https://github.com/SBoudrias/Inquirer.js/commit/dda8515eeae7665778bf7b92a8623b1f11d04ded))
- **@inquirer/search:** preserve query during async validation ([#2415](https://github.com/SBoudrias/Inquirer.js/issues/2415)) ([72cccac](https://github.com/SBoudrias/Inquirer.js/commit/72cccac834bd0d4e5baf07421ccb4ea8abf4d110))
- **@inquirer/search:** stop loading when the source fails ([#2442](https://github.com/SBoudrias/Inquirer.js/issues/2442)) ([194a2dc](https://github.com/SBoudrias/Inquirer.js/commit/194a2dcbfe0f52f4314cf8fd7005293252ac0334))
- keep the readline line in sync with displayed prompt values ([#2448](https://github.com/SBoudrias/Inquirer.js/issues/2448)) ([ba08e1d](https://github.com/SBoudrias/Inquirer.js/commit/ba08e1d3f4631b928f25c30a03498790c67da221))

### Reverts

- restore Node.js 20 support until the next major ([#2449](https://github.com/SBoudrias/Inquirer.js/issues/2449)) ([6e24763](https://github.com/SBoudrias/Inquirer.js/commit/6e247637d13f019d5681c82d45f2ad81cd272815)), closes [#2370](https://github.com/SBoudrias/Inquirer.js/issues/2370) [#2164](https://github.com/SBoudrias/Inquirer.js/issues/2164) [#2370](https://github.com/SBoudrias/Inquirer.js/issues/2370) [#2431](https://github.com/SBoudrias/Inquirer.js/issues/2431)
