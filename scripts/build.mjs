import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist');
rmSync(dist, { recursive: true, force: true });
const tsc = path.join(root, 'node_modules', 'typescript', 'bin', 'tsc');
execFileSync(process.execPath, [tsc, '-p', 'tsconfig.json'], { cwd: root, stdio: 'inherit' });
rmSync(path.join(dist, 'worker.js'), { force: true });
await build({
  entryPoints: [path.join(dist, 'ui', 'qr_code.js')],
  bundle: true,
  platform: 'browser',
  format: 'esm',
  outfile: path.join(dist, 'ui', 'qr_code.js'),
  allowOverwrite: true,
});
mkdirSync(dist, { recursive: true });
copyFileSync(path.join(root, 'src', 'ui', 'index.html'), path.join(dist, 'index.html'));
