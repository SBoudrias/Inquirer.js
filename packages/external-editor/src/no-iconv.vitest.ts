import { describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import iconv from 'iconv-lite';

// iconv-lite is an optional peer dependency. This suite verifies the decode
// path when it is NOT installed: standard encodings must decode identically
// through TextDecoder, and the CJK labels that genuinely diverge must fall
// back to TextDecoder's best-effort decode instead of crashing.
//
// Vitest's module runner hides loader side effects, so these run in real
// child Node processes. iconv-lite is made unresolvable by installing a
// throwing getter over its entry in the CommonJS require cache, which
// defeats both createRequire() and dynamic import().

const writeEncodedScript =
  "const fs=require('fs'); fs.writeFileSync(process.argv[2], Buffer.from(process.argv[1], 'hex'))";

function runWithoutIconv(hex: string): {
  status: number | null;
  stdout: string;
  stderr: string;
} {
  const srcDir = import.meta.dirname;
  // import() needs a file:// URL on Windows; createRequire takes a plain path.
  const srcUrl = pathToFileURL(path.join(srcDir, 'index.ts')).href;
  const childScript = `
    const createRequire = (await import('node:module')).createRequire;
    const require = createRequire(${JSON.stringify(path.join(srcDir, 'index.ts'))});
    const iconvPath = require.resolve('iconv-lite');

    // Simulate the package not being installed: any resolution of
    // iconv-lite throws, for require() and import() alike.
    Object.defineProperty(require.cache, iconvPath, {
      configurable: true,
      get() {
        throw new Error("Cannot find module 'iconv-lite'");
      },
    });

    const src = await import(${JSON.stringify(srcUrl)});

    const editor = new src.ExternalEditor('XXX');
    editor.editor = {
      bin: process.execPath,
      args: ['-e', ${JSON.stringify(writeEncodedScript)}, ${JSON.stringify(hex)}],
    };
    const text = editor.run();

    const loaded = Object.keys(require.cache).filter(
      (p) => p.includes('chardet') || p.includes('iconv-lite'),
    );
    console.log(JSON.stringify({ text, chardetLoaded: loaded.some((p) => p.includes('chardet')), iconvLoaded: loaded.some((p) => p.includes('iconv-lite')) }));
  `;

  return spawnSync(process.execPath, ['--input-type=module', '--eval', childScript], {
    encoding: 'utf8',
    cwd: srcDir,
  });
}

describe('decoding without iconv-lite installed', () => {
  const decodeChildOutput = (result: ReturnType<typeof runWithoutIconv>) => {
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion
    return JSON.parse(result.stdout.trim()) as {
      text: string;
      chardetLoaded: boolean;
      iconvLoaded: boolean;
    };
  };

  it('KOI8-R text decodes correctly (native TextDecoder path)', () => {
    const text = 'кириллица текст проверка';
    const hex = iconv.encode(text, 'KOI8-R').toString('hex');
    const result = runWithoutIconv(hex);

    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
    const out = decodeChildOutput(result);
    expect(out.text).toBe(text);
    expect(out.chardetLoaded).toBe(true); // detection is still needed
    expect(out.iconvLoaded).toBe(false); // must not partially load
  });

  it('UTF-16 text decodes correctly (native shim path)', () => {
    const text = 'काचं शक्नोम्यत्तुम् । नोपहिनस्ति माम् ॥';
    const hex = iconv.encode(text, 'utf16').toString('hex');

    expect(decodeChildOutput(runWithoutIconv(hex)).text).toBe(text);
  });

  it('UTF-32 text decodes correctly (native shim path)', () => {
    const text = 'UTF-32 ✓ π naïve 😀';
    const hex = iconv.encode(text, 'utf32be').toString('hex');

    expect(decodeChildOutput(runWithoutIconv(hex)).text).toBe(text);
  });

  it('EUC-KR text decodes best-effort through TextDecoder', () => {
    // Standard KS X 1001 Hangul decodes correctly without iconv-lite.
    const text = '한국어 텍스트 파일입니다';
    const hex = iconv.encode(text, 'euc-kr').toString('hex');

    expect(decodeChildOutput(runWithoutIconv(hex)).text).toBe(text);
  });
});
