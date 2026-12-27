// The editor prompt of the installed `@inquirer/prompts` barrel: it imports
// `@inquirer/external-editor` from inside the package, which the adapter has
// to replace so that no editor is spawned.
import { editor } from '@inquirer/prompts';

export function askPoem() {
  return editor({ message: 'Write a poem' });
}
