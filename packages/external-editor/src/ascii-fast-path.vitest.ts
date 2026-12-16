import { describe, it, expect } from 'vitest';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

// The ASCII fast path must decode all-ASCII content without ever loading
// chardet or iconv-lite (the lazily-loaded codecs from #2509). Vitest's module
// runner hides loader side effects, so this runs a real child Node process:
// it imports the source, decodes an ASCII temp file, and fails if either
// codec shows up in its CommonJS module cache.
const writeEncodedScript =
  "const fs=require('fs'); fs.writeFileSync(process.argv[2], Buffer.from(process.argv[1], 'hex'))";

describe('ASCII fast path does not load chardet/iconv-lite', () => {
  it('run() decodes ASCII without loading the codec modules', () => {
    const testData = 'The quick brown fox jumps over the lazy dog.\n0123456789 !@#';
    const srcDir = import.meta.dirname;
    const srcUrl = pathToFileURL(path.join(srcDir, 'index.ts')).href;
    const childScript = `
      const createRequire = (await import('node:module')).createRequire;
      const src = await import(${JSON.stringify(srcUrl)});
      const loaded = () =>
        Object.keys(createRequire(${JSON.stringify(path.join(srcDir, 'index.ts'))}).cache)
          .filter((p) => p.includes('chardet') || p.includes('iconv-lite'));

      if (loaded().length > 0) {
        console.error('codecs loaded at import time:', loaded());
        process.exit(1);
      }

      const editor = new src.ExternalEditor('XXX');
      editor.editor = {
        bin: process.execPath,
        args: ['-e', ${JSON.stringify(writeEncodedScript)}, ${JSON.stringify(
          Buffer.from(testData, 'utf8').toString('hex'),
        )}],
      };
      const text = editor.run();
      if (text !== ${JSON.stringify(testData)}) {
        console.error('decoded text mismatch:', JSON.stringify(text));
        process.exit(2);
      }
      if (loaded().length > 0) {
        console.error('codecs loaded during ASCII decode:', loaded());
        process.exit(3);
      }
      console.log('ok');
    `;

    const result = spawnSync(
      process.execPath,
      ['--input-type=module', '--eval', childScript],
      { encoding: 'utf8', cwd: srcDir },
    );

    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
    expect(result.stdout.trim()).toBe('ok');
  });
});
