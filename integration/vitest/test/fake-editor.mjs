// Stands in for a real editor: writes its text to the file the prompt
// prepares. Only reached when `@inquirer/external-editor` is NOT mocked —
// spawning a real editor in the test suite would either hang (vim) or answer
// with this boilerplate.
import { writeFileSync } from 'node:fs';

writeFileSync(process.argv[2], 'text from a real editor');
