// `npm run demo`: the app in demo mode (docs/testing.md › End to end) from
// the source, to look around by hand: its own data in .demo/ (gitignored),
// seeded on first start, offline, secrets in memory. Delete .demo/ for a
// fresh seed.

import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = path.resolve(fileURLToPath(import.meta.url), '../..');
const forge = path.join(
  repo,
  'node_modules/@electron-forge/cli/dist/electron-forge.js',
);
const child = spawn(process.execPath, [forge, 'start'], {
  cwd: repo,
  env: { ...process.env, RELAY_DEMO: path.join(repo, '.demo') },
  stdio: 'inherit',
});
child.on('exit', (code) => process.exit(code ?? 1));
