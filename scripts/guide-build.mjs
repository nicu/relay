// The Guide's own build of the app (docs/plans/docs-tutorials.md): packages
// Relay and copies its bundle (.vite/) to .vite-guide/, which the shots and
// clips launch (playwright.guides.config.ts). `npm start` rebuilds .vite/
// for its dev server whenever a file changes, and a window of that build
// opens blank without the server; the copy is out of its reach, so the app
// can run beside a recording. Build once with `npm run docs:build-app`, then
// record any areas from it; `--skip-package` copies the last package as it
// is.

import { execFileSync } from 'node:child_process';
import { cpSync, readFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const repo = path.resolve(import.meta.dirname, '..');
const from = path.join(repo, '.vite');
const to = path.join(repo, '.vite-guide');

if (!process.argv.includes('--skip-package')) {
  console.log('Packaging the app…');
  execFileSync(
    process.execPath,
    [require.resolve('@electron-forge/cli/dist/electron-forge.js'), 'package'],
    { cwd: repo, stdio: 'inherit' },
  );
}

// A dev build (npm start's, its window loading from a dev server) would
// open blank: refuse it rather than copy it.
const main = readFileSync(path.join(from, 'build/main.cjs'), 'utf8');
if (main.includes('http://localhost:517')) {
  console.error(
    'The .vite/ build is `npm start`’s (it loads from a dev server): npm start rebuilt it after packaging. Run this again.',
  );
  process.exit(1);
}

rmSync(to, { recursive: true, force: true });
cpSync(from, to, { recursive: true });
console.log('The Guide’s build is in .vite-guide/.');
