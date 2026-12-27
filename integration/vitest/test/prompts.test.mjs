import { describe, expect, it } from 'vitest';
import { screen } from '@inquirer/testing/vitest';
import { askDirectName } from '../src/cli-prompts.mjs';

// Baseline: the CLI imports the prompt package itself, which Vitest inlines —
// this already worked through the adapter's vi.mock() registry.
describe('@inquirer/prompts consumer', () => {
  it('drives a prompt imported by the CLI itself', { timeout: 5000 }, async () => {
    const answer = askDirectName();

    expect(screen.getScreen()).toContain('Direct name');
    screen.type('ada');
    screen.keypress('enter');

    expect(await answer).toBe('ada');
  });
});
