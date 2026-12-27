import { describe, expect, it } from '@jest/globals';
import { screen } from '@inquirer/testing/jest';
import { askDirectName } from '@inquirer/consumer-fixture/prompts';

// Baseline: the CLI imports the prompt package itself rather than reaching it
// through another package — the direct shape, kept as the control case.
describe('@inquirer/prompts consumer', () => {
  it('drives a prompt imported by the CLI itself', async () => {
    const answer = askDirectName();

    expect(screen.getScreen()).toContain('Direct name');
    screen.type('ada');
    screen.keypress('enter');

    expect(await answer).toBe('ada');
  }, 5000);
});
