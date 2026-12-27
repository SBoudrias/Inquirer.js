// A CLI the way a consumer ships one: it imports the installed
// `@inquirer/i18n`, which imports `@inquirer/prompts` itself.
import { input, select } from '@inquirer/i18n';

export function askNameAndFlavor() {
  return (async () => {
    const name = await input({ message: 'Your name' });
    const flavor = await select({
      message: 'Favorite flavor',
      choices: ['vanilla', 'chocolate'],
    });
    return { name, flavor };
  })();
}
