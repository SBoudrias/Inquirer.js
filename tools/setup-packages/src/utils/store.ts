import path from 'node:path';
import { parse as parseJsonc } from 'jsonc-parser';
import { create as createMemFs } from 'mem-fs';
import { create as createEditor, type MemFsEditorFile } from 'mem-fs-editor';
import { jsonc } from '@mem-fs/jsonc';
import { diffJsonPaths } from './jsonc.ts';

/** How the text staged for a file differs from what is on disk. */
type StagedFile = { kind: 'missing' } | { kind: 'outdated'; paths: string[] };

/** The mem-fs-backed store returned by `createWorkspaceStore`. */
export type WorkspaceStore = ReturnType<typeof createWorkspaceStore>;

/**
 * The workspace setup files held in a mem-fs store: files are read from disk
 * once, mutated in memory, and staged back as rendered text; `commit()`
 * persists every staged file in one pass. The editor is JSONC-native via the
 * `@mem-fs/jsonc` adapter, so staging patches existing text in place —
 * comments, key order, and formatting survive. Paths are POSIX-style and
 * relative to `cwd`, so messages read the same on every platform.
 */
export function createWorkspaceStore(cwd = process.cwd()) {
  const editor = createEditor(createMemFs<MemFsEditorFile>(), { json: jsonc });

  return {
    /** Whether a file exists on disk or in the store. */
    exists(filepath: string): boolean {
      return editor.exists(path.resolve(cwd, filepath));
    },

    /**
     * Parse a JSON file (JSONC comments allowed); undefined when missing.
     * The parse parameter carries jsonc-parser's `any` return into `T` —
     * a default parameter absorbs it without an unsafe assertion.
     */
    readJSON<T>(
      filepath: string,
      parse: (text: string) => T = parseJsonc,
    ): T | undefined {
      const file = editor.store.get(path.resolve(cwd, filepath));
      if (file.contents === null) return undefined;
      return parse(file.contents.toString());
    },

    /**
     * Stage the final text of a JSON file: `content` is rendered by the
     * JSONC adapter (patching the current text when the file exists,
     * serializing from scratch otherwise), and staged only when the result
     * differs from what is on disk. Returns how the staged text drifted —
     * undefined when the file was already up to date.
     */
    stageJSON(filepath: string, content: unknown): StagedFile | undefined {
      const file = editor.store.get(path.resolve(cwd, filepath));
      const text = file.contents === null ? undefined : file.contents.toString();

      const rendered = jsonc.stringify(content, { originalText: text });
      if (rendered === text) return undefined;

      editor.write(file.path, rendered);
      return text === undefined
        ? { kind: 'missing' }
        : { kind: 'outdated', paths: diffJsonPaths(jsonc.parse(text), content) };
    },

    /** Files matching the glob patterns, relative to `cwd` and POSIX-style. */
    async glob(patterns: string[]): Promise<string[]> {
      const files = await editor.globAsync(patterns, { fromBasePath: cwd });
      return files.map((file) => path.relative(cwd, file).replaceAll(path.sep, '/'));
    },

    /** Persist every file staged so far. */
    commit(): Promise<void> {
      return editor.commit();
    },
  };
}
