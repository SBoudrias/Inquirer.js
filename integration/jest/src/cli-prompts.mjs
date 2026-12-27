// A CLI importing a prompt package directly, kept as the baseline that worked
// before installed-package support existed.
import { input } from '@inquirer/prompts';

export function askDirectName() {
  return input({ message: 'Direct name' });
}
