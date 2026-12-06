# Change Log

All notable changes to this project will be documented in this file.
See [Conventional Commits](https://conventionalcommits.org) for commit guidelines.

# [7.0.0](https://github.com/SBoudrias/Inquirer.js/compare/%40inquirer%2Fconfirm%406.4.2...%40inquirer%2Fconfirm%407.0.0) (2026-12-06)

- chore!: drop Node.js 20 support (#2450) ([f85df48](https://github.com/SBoudrias/Inquirer.js/commit/f85df484211f68124285d5a4bfb69b2eea95a118)), closes [#2450](https://github.com/SBoudrias/Inquirer.js/issues/2450) [#2370](https://github.com/SBoudrias/Inquirer.js/issues/2370) [#2449](https://github.com/SBoudrias/Inquirer.js/issues/2449) [#2164](https://github.com/SBoudrias/Inquirer.js/issues/2164) [#2431](https://github.com/SBoudrias/Inquirer.js/issues/2431)

### BREAKING CHANGES

- engines.node is now ^22.22.2 || ^24.15.0 || >=26.0.0
  across all workspaces, dropping support for Node.js 20 and for 22.x/23.x
  versions below those lines.

## [6.4.2](https://github.com/SBoudrias/Inquirer.js/compare/%40inquirer%2Fconfirm%406.4.1...%40inquirer%2Fconfirm%406.4.2) (2026-12-05)

**Note:** Version bump only for package @inquirer/confirm

## [6.4.1](https://github.com/SBoudrias/Inquirer.js/compare/%40inquirer%2Fconfirm%406.4.0...%40inquirer%2Fconfirm%406.4.1) (2026-11-21)

### Bug Fixes

- **@inquirer/confirm:** show complete characters in keyword hints ([#2420](https://github.com/SBoudrias/Inquirer.js/issues/2420)) ([b31c565](https://github.com/SBoudrias/Inquirer.js/commit/b31c5650c4c912076b216495ae9bc7af256fdae7))
- keep the readline line in sync with displayed prompt values ([#2448](https://github.com/SBoudrias/Inquirer.js/issues/2448)) ([ba08e1d](https://github.com/SBoudrias/Inquirer.js/commit/ba08e1d3f4631b928f25c30a03498790c67da221))
- strict confirm keyword precedence and plain-decimal number parsing ([#2435](https://github.com/SBoudrias/Inquirer.js/issues/2435)) ([7fc5c8a](https://github.com/SBoudrias/Inquirer.js/commit/7fc5c8a38db0774e7d461c9f67202de9807389d3))

### Reverts

- restore Node.js 20 support until the next major ([#2449](https://github.com/SBoudrias/Inquirer.js/issues/2449)) ([6e24763](https://github.com/SBoudrias/Inquirer.js/commit/6e247637d13f019d5681c82d45f2ad81cd272815)), closes [#2370](https://github.com/SBoudrias/Inquirer.js/issues/2370) [#2164](https://github.com/SBoudrias/Inquirer.js/issues/2164) [#2370](https://github.com/SBoudrias/Inquirer.js/issues/2370) [#2431](https://github.com/SBoudrias/Inquirer.js/issues/2431)
