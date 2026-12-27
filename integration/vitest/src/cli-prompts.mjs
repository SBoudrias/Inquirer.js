// A CLI importing a prompt package directly. Vitest inlines this file, so the
// adapter's vi.mock() registry already covers the import; kept as the baseline
// that worked before the installed-package hooks.
import { input } from '@inquirer/prompts';

export function askDirectName() {
  return input({ message: 'Direct name' });
}
