# `@inquirer/list-utils`

Reusable utilities for building list-like Inquirer prompts (select, checkbox,
rawlist, search, or your own): choice normalization, separator-aware guards,
and arrow-key navigation helpers.

## Installation

<table>
<tr>
  <th>yarn</th>
  <th>pnpm</th>
</tr>
<tr>
<td>

```sh
yarn add @inquirer/list-utils
```

</td>
<td>

```sh
pnpm add @inquirer/list-utils
```

</td>
</tr>
</table>

## Usage

```ts
import {
  normalizeChoices,
  isSelectable,
  isNavigable,
  useChoiceBounds,
  nextCyclicIndex,
  nthChoiceIndex,
} from '@inquirer/list-utils';
```

- `normalizeChoices(choices)` maps a config's `choices` list (bare values,
  choice objects, separators) into fully-resolved normalized choices.
- `normalizeChoice(choice)` normalizes a single entry; prompts with extra
  per-choice fields (checkbox's `checked`, rawlist's `key`) build on it.
- `isSelectable(item)` / `isNavigable(item)` narrow separators and disabled
  choices out.
- `useChoiceBounds(items, isNavigableItem, promptName)` computes the first/last
  navigable index and throws when nothing is selectable.
- `nextCyclicIndex(items, active, offset, canLand)` walks a wrapping list for
  arrow-key navigation.
- `nthChoiceIndex(items, n)` finds the nth non-separator item (digit
  shortcuts).

`Separator`, `useMemo` and the hook types it builds on come from
`@inquirer/core`, a peer of this package.
