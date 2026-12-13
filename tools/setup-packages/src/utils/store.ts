import path from 'node:path';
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
 * persists every staged file in one pass — byte-identical writes are no-ops,
 * so up-to-date files are not rewritten. The editor is JSONC-native via the
 * `@mem-fs/jsonc` adapter, so staging patches existing text in place —
 * comments, key order, and formatting survive. Paths are POSIX-style and
 * relative to `cwd` (the editor resolves them, never `process.cwd()`), so
 * messages read the same on every platform.
 */
export function createWorkspaceStore(cwd = process.cwd()) {
  const editor = createEditor(createMemFs<MemFsEditorFile>(), { cwd, json: jsonc });

  return {
    /** Whether a file exists on disk or in the store. */
    exists(filepath: string): boolean {
      return editor.exists(filepath);
    },

    /**
     * Parse a JSON file (JSONC comments allowed); `defaults` when missing.
     * The generic types the call like mem-fs-editor's own `readJSON`.
     */
    readJSON<T>(filepath: string, defaults?: T): T | undefined {
      return editor.readJSON<T>(filepath, defaults);
    },

    /**
     * Stage the final text of a JSON file: `content` is rendered by the
     * JSONC adapter (patching the current text when the file exists,
     * serializing from scratch otherwise). Returns how the staged text
     * drifted from what is on disk — an empty `paths` list when the values
     * already match.
     */
    stageJSON(filepath: string, content: unknown): StagedFile {
      const text = editor.read(filepath, { defaults: undefined });
      editor.write(filepath, jsonc.stringify(content, { originalText: text }));
      return text === undefined
        ? { kind: 'missing' }
        : { kind: 'outdated', paths: diffJsonPaths(jsonc.parse(text), content) };
    },

    /** Files matching the glob patterns, relative to `cwd` and POSIX-style. */
    async glob(patterns: string[]): Promise<string[]> {
      const files = await editor.globAsync(patterns);
      return files.map((file) => path.relative(cwd, file).replaceAll(path.sep, '/'));
    },

    /** Persist every file staged so far. */
    commit(): Promise<void> {
      return editor.commit();
    },
  };
}
