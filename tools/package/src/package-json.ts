import fs from 'node:fs';
import fsPromises from 'node:fs/promises';
import Module from 'node:module';
import path from 'node:path';
import { parse as parseJsonc } from 'jsonc-parser';
import type { PackageJson } from 'type-fest';

function asPackageJson(value: unknown, source: string): PackageJson {
  if (value == null || typeof value !== 'object' || Array.isArray(value)) {
    throw new TypeError(`Expected ${source} to contain a package.json object`);
  }

  // oxlint-disable-next-line typescript/no-unsafe-type-assertion
  return value as PackageJson;
}

function errorCode(error: unknown) {
  return error && typeof error === 'object' && 'code' in error
    ? String(error.code)
    : undefined;
}

function createRequireFrom(fromDirectory: string) {
  return Module.createRequire(path.join(fromDirectory, 'package.json'));
}

/**
 * Call `probe` on `fromDirectory`, then on each parent directory, until it
 * returns a path or the filesystem root is reached.
 */
function walkUp(fromDirectory: string, probe: (directory: string) => string | undefined) {
  let directory = fromDirectory;
  let found: string | undefined;

  do {
    found = probe(directory);
    const parent = path.dirname(directory);
    if (parent === directory) break;
    directory = parent;
  } while (!found);

  return found;
}

function findPackageJson(fromDirectory: string) {
  return walkUp(fromDirectory, (directory) => {
    const packageJsonPath = path.join(directory, 'package.json');
    return fs.existsSync(packageJsonPath) ? packageJsonPath : undefined;
  });
}

function findNodeModulesPackageJson(name: string, fromDirectory: string) {
  return walkUp(fromDirectory, (directory) => {
    const packageJsonPath = path.join(directory, 'node_modules', name, 'package.json');
    return fs.existsSync(packageJsonPath) ? packageJsonPath : undefined;
  });
}

export function readPackageJsonFile(filepath: string): PackageJson {
  return asPackageJson(parseJsonc(fs.readFileSync(filepath, 'utf8')), filepath);
}

export async function writePackageJsonFile(
  filepath: string,
  packageJson: PackageJson,
): Promise<void> {
  await fsPromises.writeFile(
    filepath,
    `${JSON.stringify(packageJson, null, 2)}
`,
  );
}

export function resolveDependencyPackageJson(
  name: string,
  fromDirectory = process.cwd(),
): PackageJson | undefined {
  const requireFromDirectory = createRequireFrom(fromDirectory);

  try {
    const packageJson: unknown = requireFromDirectory(`${name}/package.json`);
    return asPackageJson(packageJson, `${name}/package.json`);
  } catch (error: unknown) {
    const code = errorCode(error);
    if (code !== 'ERR_PACKAGE_PATH_NOT_EXPORTED' && code !== 'MODULE_NOT_FOUND') {
      throw error;
    }
  }

  try {
    const entrypoint = requireFromDirectory.resolve(name);
    const entrypointPackageJsonPath = findPackageJson(path.dirname(entrypoint));
    if (entrypointPackageJsonPath != null) {
      return readPackageJsonFile(entrypointPackageJsonPath);
    }
  } catch (error: unknown) {
    const code = errorCode(error);
    if (code !== 'ERR_PACKAGE_PATH_NOT_EXPORTED' && code !== 'MODULE_NOT_FOUND') {
      throw error;
    }
  }

  const packageJsonPath = findNodeModulesPackageJson(name, fromDirectory);
  if (packageJsonPath != null) {
    return readPackageJsonFile(packageJsonPath);
  }

  return undefined;
}
