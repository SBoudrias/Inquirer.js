# Change Log

All notable changes to this project will be documented in this file.
See [Conventional Commits](https://conventionalcommits.org) for commit guidelines.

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
