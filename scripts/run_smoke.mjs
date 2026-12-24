import { build } from 'esbuild';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const outDir = mkdtempSync(join(tmpdir(), 'cloverbrook-smoke-'));
const outFile = join(outDir, 'smoke_test.mjs');

try {
  await build({
    entryPoints: [join(root, 'scripts', 'smoke_test.ts')],
    outfile: outFile,
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node18',
    logLevel: 'silent'
  });
  execFileSync(process.execPath, [outFile], { stdio: 'inherit' });
} finally {
  rmSync(outDir, { recursive: true, force: true });
}
