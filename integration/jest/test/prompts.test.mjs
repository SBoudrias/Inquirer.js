import { describe, expect, it } from '@jest/globals';
import { screen } from '@inquirer/testing/jest';
import { askDirectName } from '../src/cli-prompts.mjs';

// Baseline: the CLI imports the prompt package itself, so Jest's own module
// registry already covers it through the adapter's jest.doMock() calls.
describe('@inquirer/prompts consumer', () => {
  it('drives a prompt imported by the CLI itself', async () => {
    const answer = askDirectName();

    expect(screen.getScreen()).toContain('Direct name');
    screen.type('ada');
    screen.keypress('enter');

    expect(await answer).toBe('ada');
  }, 5000);
});
