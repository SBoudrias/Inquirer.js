import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

/**
 * Create temp directories under a shared prefix, tracking each one so a test
 * file can remove them in `afterEach`.
 */
export function createTempDirs(prefix: string): {
  makeTempDir(): Promise<string>;
  removeTempDirs(): Promise<void>;
} {
  const dirs: string[] = [];

  return {
    async makeTempDir() {
      const dir = await fs.mkdtemp(path.join(os.tmpdir(), prefix));
      dirs.push(dir);
      return dir;
    },
    async removeTempDirs() {
      await Promise.all(dirs.map((dir) => fs.rm(dir, { recursive: true, force: true })));
      dirs.length = 0;
    },
  };
}

export async function writeJson(filepath: string, value: unknown): Promise<void> {
  await fs.mkdir(path.dirname(filepath), { recursive: true });
  await fs.writeFile(filepath, `${JSON.stringify(value, null, 2)}\n`);
}
