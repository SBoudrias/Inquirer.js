import path from 'node:path';
import type { PackageJson, TsConfigJson } from 'type-fest';
import { createWorkspaceStore } from './utils/store.ts';
import { applyMetadataRules, cleanupPackage } from './rules/metadata.ts';
import { applyTypeScriptRules } from './rules/build.ts';
import { validateRootPackage } from './rules/root.ts';

/**
 * Generate the workspace setup (package.json metadata & tsconfig.json wiring)
 * for every package in the monorepo.
 *
 * Every setup file is loaded into a mem-fs store; the rules mutate the parsed
 * files in memory and the rendered text is staged back in the store. In write
 * mode (the default) `commit()` persists the staged files in one pass. In
 * check mode nothing is written; instead one message per missing or outdated
 * file is returned, so callers can fail (e.g. in CI) without a git diff —
 * a file is reported exactly when staging it would change anything.
 */
export async function setupPackages({
  check,
  cwd = process.cwd(),
}: {
  check: boolean;
  cwd?: string;
}): Promise<string[]> {
  const store = createWorkspaceStore(cwd);
  const drift: string[] = [];

  // Stage the final text of a setup file and, in check mode, report its
  // drift: a file the rules changed is missing or outdated; an up-to-date
  // file is left alone (not staged, so `commit()` never touches it).
  // Ordering-insensitive value differences define drift: `yarn setup` runs
  // oxfmt after this tool, which normalizes array and key order, so a
  // differently-ordered file with the right values is not drift (write mode
  // still stages it, keeping the text normalized).
  function stageJSON(filepath: string, content: unknown) {
    const staged = store.stageJSON(filepath, content);
    if (!staged || !check) return;

    if (staged.kind === 'missing') {
      drift.push(`${filepath} is missing`);
    } else if (staged.paths.length > 0) {
      const summary =
        staged.paths.length > 10
          ? `${staged.paths.slice(0, 10).join(', ')}, …`
          : staged.paths.join(', ');
      drift.push(`${filepath} is outdated (${summary})`);
    }
  }

  const rootPkg = store.readJSON<PackageJson>('package.json');
  if (rootPkg === undefined) {
    throw new Error(`No package.json found in ${cwd}`);
  }
  const validatedRoot = validateRootPackage(rootPkg);
  // Glob paths are POSIX-style (a backslash is an escape); the store keeps
  // every derived path POSIX too, so messages read the same on Windows.
  const paths = await store.glob([
    ...validatedRoot.workspaces.map((workspace) =>
      path.posix.join(workspace, 'package.json'),
    ),
    '!**/node_modules',
  ]);

  const packages: [string, PackageJson][] = [];
  for (const pkgPath of paths) {
    const pkg = store.readJSON<PackageJson>(pkgPath);
    if (pkg === undefined) {
      throw new Error(`Failed to parse ${pkgPath}`);
    }
    packages.push([pkgPath, pkg]);
  }
  // Every TS package is pinned to the first TypeScript version the workspace
  // declares.
  let typescriptVersion: string | undefined;
  for (const [, pkg] of packages) {
    typescriptVersion =
      pkg.dependencies?.['typescript'] ?? pkg.devDependencies?.['typescript'];
    if (typescriptVersion !== undefined) break;
  }

  for (const [pkgPath, pkg] of packages) {
    const dir = path.posix.dirname(pkgPath);
    const tsconfigPath = path.posix.join(dir, 'tsconfig.json');

    applyMetadataRules(pkg, { rootPkg: validatedRoot, dir, store });
    const tsconfig = applyTypeScriptRules(pkg, {
      dir,
      store,
      tsconfig: store.readJSON<TsConfigJson>(tsconfigPath),
      typescriptVersion,
    });

    stageJSON(pkgPath, cleanupPackage(pkg));
    if (tsconfig) stageJSON(tsconfigPath, tsconfig);
  }

  if (!check) await store.commit();
  return drift;
}
