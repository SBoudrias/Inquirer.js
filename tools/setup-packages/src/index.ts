import path from 'node:path';
import { jsonc } from '@mem-fs/jsonc';
import { create as createMemFs } from 'mem-fs';
import { create as createEditor } from 'mem-fs-editor';
import type { MemFsEditorFile } from 'mem-fs-editor';
import type { PackageJson, TsConfigJson } from 'type-fest';
import { diffJsonPaths } from './utils/jsonc.ts';
import { applyMetadataRules, cleanupPackage } from './rules/metadata.ts';
import { applyTypeScriptRules } from './rules/build.ts';
import { validateRootPackage } from './rules/root.ts';

/**
 * Generate the workspace setup (package.json metadata & tsconfig.json wiring)
 * for every package in the monorepo.
 *
 * Every setup file is loaded into a mem-fs editor; the rules mutate the parsed
 * files in memory and the rendered text is staged back in the editor. In write
 * mode (the default) `commit()` persists the staged files in one pass. In
 * check mode nothing is written; instead one message per missing or outdated
 * file is returned, so callers can fail (e.g. in CI) without a git diff — a
 * file is reported when its values differ from what the rules would write, not
 * when only its ordering does (`stageJSON` below says why).
 */
export async function setupPackages({
  check,
  cwd = process.cwd(),
}: {
  check: boolean;
  cwd?: string;
}): Promise<string[]> {
  const editor = createEditor(createMemFs<MemFsEditorFile>(), { cwd, json: jsonc });
  const drift: string[] = [];

  // Stage the final text of every setup file and, in check mode, report its
  // drift: a file the rules changed is missing or outdated. Byte-identical
  // stages are no-ops at commit, so up-to-date files are never rewritten.
  // Ordering-insensitive value differences define drift: `yarn setup` runs
  // oxfmt after this tool, which normalizes array and key order, so a
  // differently-ordered file with the right values is not drift (write mode
  // still stages it, keeping the text normalized).
  function stageJSON(filepath: string, content: unknown) {
    const text = editor.exists(filepath) ? editor.read(filepath) : undefined;
    // Staged either way: in check mode this only touches the in-memory store,
    // since `commit()` is skipped below.
    editor.writeJSON(filepath, content);
    if (!check) return;

    if (text === undefined) {
      drift.push(`${filepath} is missing`);
      return;
    }

    const paths = diffJsonPaths(jsonc.parse(text), content);
    if (paths.length > 0) {
      const summary =
        paths.length > 10 ? `${paths.slice(0, 10).join(', ')}, …` : paths.join(', ');
      drift.push(`${filepath} is outdated (${summary})`);
    }
  }

  const rootPkg = editor.readJSON<PackageJson>('package.json');
  if (rootPkg === undefined) {
    throw new Error(`No package.json found in ${cwd}`);
  }
  const validatedRoot = validateRootPackage(rootPkg);
  // Glob paths are POSIX-style (a backslash is an escape); the editor resolves
  // them relative to `cwd`, so every derived path is POSIX and messages read
  // the same on Windows.
  const paths = await editor.globAsync(
    [
      ...validatedRoot.workspaces.map((workspace) =>
        path.posix.join(workspace, 'package.json'),
      ),
      '!**/node_modules',
    ],
    { relative: true },
  );

  const packages: { pkgPath: string; pkg: PackageJson }[] = [];
  for (const pkgPath of paths) {
    // `readJSON` throws on a parse error, so this is only the missing file
    // case (globAsync only matches files that exist).
    const pkg = editor.readJSON<PackageJson>(pkgPath);
    if (pkg === undefined) {
      throw new Error(`Missing ${pkgPath}`);
    }
    packages.push({ pkgPath, pkg });
  }
  // Every TS package is pinned to the first TypeScript version the workspace
  // declares.
  let typescriptVersion: string | undefined;
  for (const { pkg } of packages) {
    typescriptVersion =
      pkg.dependencies?.['typescript'] ?? pkg.devDependencies?.['typescript'];
    if (typescriptVersion !== undefined) break;
  }

  for (const { pkgPath, pkg } of packages) {
    const dir = path.posix.dirname(pkgPath);
    const tsconfigPath = path.posix.join(dir, 'tsconfig.json');

    applyMetadataRules(pkg, { rootPkg: validatedRoot, dir, editor });
    const tsconfig = applyTypeScriptRules(pkg, {
      dir,
      editor,
      tsconfig: editor.readJSON<TsConfigJson>(tsconfigPath),
      typescriptVersion,
    });

    stageJSON(pkgPath, cleanupPackage(pkg));
    if (tsconfig) stageJSON(tsconfigPath, tsconfig);
  }

  if (!check) await editor.commit();
  return drift;
}
