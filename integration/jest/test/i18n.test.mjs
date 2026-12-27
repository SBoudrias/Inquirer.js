import { describe, expect, it } from '@jest/globals';
// The adapter must be imported before the CLI, as documented.
import { screen } from '@inquirer/testing/jest';
import { askNameAndFlavor } from '@inquirer/consumer-fixture/i18n';

// `@inquirer/i18n` is an installed package importing `@inquirer/prompts`
// itself: the adapter's jest.doMock() registrations have to reach it through
// Jest's module registry, or the prompts render on the real terminal and the
// test hangs.
describe('@inquirer/i18n consumer', () => {
  it('drives the prompts of an installed i18n package', async () => {
    const result = askNameAndFlavor();

    expect(screen.getScreen()).toContain('Your name');
    screen.type('ada');
    screen.keypress('enter');

    await screen.next();
    expect(screen.getScreen()).toContain('Favorite flavor');
    screen.keypress('down');
    screen.keypress('enter');

    expect(await result).toEqual({ name: 'ada', flavor: 'chocolate' });
  }, 5000);
});
