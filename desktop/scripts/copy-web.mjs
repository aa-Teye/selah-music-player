// Builds Selah for the web (from ../mobile) and copies it into ./web for the computer app.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const desktop = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const mobile = path.resolve(desktop, '..', 'mobile');
const built = path.join(mobile, 'dist-web');
const target = path.join(desktop, 'web');

if (!process.argv.includes('--skip-build')) {
  const run = spawnSync('npx', ['expo', 'export', '-p', 'web', '--output-dir', 'dist-web'], {
    cwd: mobile,
    stdio: 'inherit',
    shell: process.platform === 'win32'
  });
  if (run.status !== 0) process.exit(run.status || 1);
}
if (!fs.existsSync(path.join(built, 'index.html'))) {
  console.error(`No web build found in ${built}`);
  process.exit(1);
}
fs.rmSync(target, { recursive: true, force: true });
fs.cpSync(built, target, { recursive: true });
console.log(`Selah web build copied to ${target}`);
