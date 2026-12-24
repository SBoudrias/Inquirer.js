import path from 'node:path';
import { subset, validRange } from 'semver';
import type { PackageJson } from 'type-fest';
import { fileExists } from '../utils/fs.ts';
import { isJsonObject } from '../utils/jsonc.ts';

/**
 * Normalize the fields every workspace package shares: default structures,
 * the engines.node floor, and the root metadata mirrored on public packages.
 */
export async function applyMetadataRules(
  pkg: PackageJson,
  {
    rootPkg,
    dir,
    cwd = process.cwd(),
  }: {
    rootPkg: Pick<PackageJson, 'author' | 'license' | 'repository' | 'keywords'> & {
      engines: { node: string };
    };
    dir: string;
    // Workspace root `dir` (a POSIX-style package path) is relative to.
    cwd?: string;
  },
): Promise<void> {
  pkg.devDependencies ??= {};
  pkg.engines ??= {};
  pkg.publishConfig ??= {};
  pkg.scripts ??= {};
  pkg.exports ??= {};
  pkg.sideEffects ??= false;

  // A package range must be valid and a subset of the root range.
  const pkgNodeRange = pkg.engines['node'];
  if (
    typeof pkgNodeRange !== 'string' ||
    validRange(pkgNodeRange) == null ||
    !subset(pkgNodeRange, rootPkg.engines.node)
  ) {
    pkg.engines['node'] = rootPkg.engines.node;
  }

  if (pkg.private === true) return;

  // Mirror the root metadata; guards keep fields the root doesn't set absent
  // rather than writing `undefined` into them.
  if (rootPkg.author !== undefined) pkg.author = rootPkg.author;
  if (rootPkg.license !== undefined) pkg.license = rootPkg.license;
  if (rootPkg.repository !== undefined) pkg.repository = rootPkg.repository;
  if (!dir.startsWith('tools/')) {
    pkg.keywords = [...new Set([...(rootPkg.keywords ?? []), ...(pkg.keywords ?? [])])];
  }
  pkg.publishConfig = { access: 'public' };

  const repoUrl = githubUrl(rootPkg.repository);
  if (repoUrl && (await fileExists(path.resolve(cwd, dir, 'README.md')))) {
    // GitHub serves `blob/HEAD` from the default branch, whatever its name.
    pkg.homepage = `${repoUrl}/blob/HEAD/${dir}/README.md`;
  }
}

/**
 * `https://github.com/<owner>/<repo>` from a package.json `repository` field:
 * a URL (https, ssh, `git+` prefixed) or the `github:o/r` and `o/r` shorthands.
 * Undefined when the field is missing or not a GitHub repository.
 */
export function githubUrl(repository: PackageJson['repository']): string | undefined {
  const url = typeof repository === 'string' ? repository : repository?.url;
  const match =
    url &&
    /^(?:github:|(?:git\+)?(?:https|ssh):\/\/(?:git@)?github\.com\/|git@github\.com:)?([^/:]+\/[^/]+?)(?:\.git)?$/.exec(
      url,
    );
  return match ? `https://github.com/${match[1]}` : undefined;
}

/**
 * Last step: strip publishing metadata from private packages, and return the
 * package without the keys holding empty objects.
 */
export function cleanupPackage(pkg: PackageJson): PackageJson {
  if (pkg.private === true) {
    delete pkg.author;
    delete pkg.license;
    delete pkg.repository;
    delete pkg.keywords;
    delete pkg.homepage;
    delete pkg.publishConfig;
    delete pkg.files;
  }

  return Object.fromEntries(
    Object.entries(pkg).filter(
      ([, value]) => !isJsonObject(value) || Object.keys(value).length > 0,
    ),
  );
}
