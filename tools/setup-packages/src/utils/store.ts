import path from 'node:path';
import { parse as parseJsonc } from 'jsonc-parser';
import { create as createMemFs } from 'mem-fs';
import { create as createEditor, type MemFsEditorFile } from 'mem-fs-editor';
import { diffJsonPaths, renderJSON } from './jsonc.ts';

/** How the text staged for a file differs from what is on disk. */
type StagedFile = { kind: 'missing' } | { kind: 'outdated'; paths: string[] };

/** The mem-fs-backed store returned by `createWorkspaceStore`. */
export type WorkspaceStore = ReturnType<typeof createWorkspaceStore>;

/**
 * The workspace setup files held in a mem-fs store: each file is read from
 * disk once, mutated in memory, and staged back as rendered text; `commit()`
 * persists every staged file in a single pass. Paths in and out are
 * POSIX-style and relative to `cwd`, so messages and derived paths read the
 * same on every platform.
 */
export function createWorkspaceStore(cwd = process.cwd()) {
  const editor = createEditor(createMemFs<MemFsEditorFile>());

  return {
    /** Whether a file exists on disk or in the store. */
    exists(filepath: string): boolean {
      return editor.exists(path.resolve(cwd, filepath));
    },

    /** Parse a JSON file (JSONC comments allowed); undefined when missing. */
    // oxlint-disable-next-line typescript-eslint/no-unnecessary-type-parameters
    readJSON<T>(filepath: string): T | undefined {
      const text: string | undefined = editor.read(path.resolve(cwd, filepath), {
        defaults: undefined,
      });
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion
      return text === undefined ? undefined : (parseJsonc(text) as T);
    },

    /** Files matching the glob patterns, relative to `cwd` and POSIX-style. */
    async glob(patterns: string[]): Promise<string[]> {
      const files = await editor.globAsync(patterns, { fromBasePath: cwd });
      return files.map((file) => path.relative(cwd, file).replaceAll(path.sep, '/'));
    },

    /**
     * Stage the final text of a JSON file: `content` is rendered by patching
     * the current text (comments and formatting survive), and staged only
     * when the result differs from what is on disk. Returns how the staged
     * text drifted — undefined when the file was already up to date.
     */
    stageJSON(filepath: string, content: unknown): StagedFile | undefined {
      const absolute = path.resolve(cwd, filepath);
      const text: string | undefined = editor.read(absolute, {
        defaults: undefined,
      });

      const rendered = renderJSON(text, content);
      if (rendered === text) return undefined;

      editor.write(absolute, rendered);
      return text === undefined
        ? { kind: 'missing' }
        : { kind: 'outdated', paths: diffJsonPaths(parseJsonc(text), content) };
    },

    /** Persist every file staged so far. */
    commit(): Promise<void> {
      return editor.commit();
    },
  };
}
