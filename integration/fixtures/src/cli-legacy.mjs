// A CLI on the legacy `inquirer` package: its prompt module pulls
// `@inquirer/prompts` from inside the installed package.
import inquirer from 'inquirer';

export function askLegacyName() {
  return inquirer.prompt([{ name: 'name', message: 'Legacy name', type: 'input' }]);
}
