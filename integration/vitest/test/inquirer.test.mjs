import { describe, expect, it } from 'vitest';
import { screen } from '@inquirer/testing/vitest';
import { askLegacyName } from '@inquirer/consumer-fixture/legacy';

// The legacy `inquirer` package resolves `@inquirer/prompts` inside its own
// installed files.
describe('inquirer consumer', () => {
  it('drives a legacy prompt module', { timeout: 5000 }, async () => {
    const answers = askLegacyName();

    // The legacy prompt module starts its first prompt after a microtask.
    await screen.next();
    expect(screen.getScreen()).toContain('Legacy name');
    screen.type('ada');
    screen.keypress('enter');

    expect(await answers).toEqual({ name: 'ada' });
  });
});
