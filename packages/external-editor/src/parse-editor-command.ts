export type EditorParams = {
  args: string[];
  bin: string;
};

const isSpace = (char: string): boolean => /\s/.test(char);

/**
 * Split an editor command (from `$VISUAL` or `$EDITOR`) into words.
 *
 * Words are separated by whitespace. A word that starts with a double or a
 * single quote runs up to the matching closing quote, so quoted paths and
 * arguments may contain spaces (`"C:\Program Files\Code.exe" --wait`,
 * `vim -c "set ft=markdown"`), and `''` or `""` gives an empty argument
 * (`emacsclient -a ''`). Any text right after the closing quote, up to the next
 * whitespace, joins the same word. If the closing quote is missing, the rest of
 * the command is taken as the word. Quotes inside a bare word and backslashes
 * are kept as typed, so Windows paths need no escaping.
 */
function splitCommand(command: string): string[] {
  const words: string[] = [];
  let index = 0;

  while (index < command.length) {
    if (isSpace(command[index]!)) {
      index += 1;
      continue;
    }

    let word = '';
    const quote = command[index];
    if (quote === '"' || quote === "'") {
      const closeQuote = command.indexOf(quote, index + 1);
      if (closeQuote === -1) {
        words.push(command.slice(index + 1));
        break;
      }
      word = command.slice(index + 1, closeQuote);
      index = closeQuote + 1;
    }

    while (index < command.length && !isSpace(command[index]!)) {
      word += command[index];
      index += 1;
    }

    words.push(word);
  }

  return words;
}

export function parseEditorCommand(editor: string): EditorParams {
  const [bin = '', ...args] = splitCommand(editor);
  return { bin, args };
}
