import { afterEach } from 'vitest';
import { assertPromptsSettled } from '@inquirer/testing';

// Every prompt this repo's tests render through `render()` must be settled when
// the test ends. `assertPromptsSettled()` — opt-in in the package — throws for
// the ones left pending and clears what was tracked, so the failure lands on
// the test that leaked the prompt, and the next test starts from an empty list.
afterEach(() => {
  assertPromptsSettled();
});
