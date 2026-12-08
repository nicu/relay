// `npm run docs:refresh`: makes the docs site again from the app as it is
// now, and says what changed since the last commit (docs/plans/docs-site.md).
//
//   1. packages the app (skip with --skip-package),
//   2. runs every guide script (e2e/guides/), which takes every screenshot
//      at the same fixed moment, so a shot changes only when the app does,
//   3. builds the site: its reference pages from the app, then the pages,
//      then the check that nothing private is in it,
//   4. compares each screenshot and reference page with the committed one:
//      added, removed or changed (with how much, and a picture of where),
//      written to test-results/docs-report.md.
//
// Each step runs without a shell; a failing step stops the rest.

import { execFileSync, spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pixelmatch from 'pixelmatch';
import { PNG } from 'pngjs';

const repo = path.resolve(fileURLToPath(import.meta.url), '../..');
const SHOTS = 'website/static/shots';
const REFERENCE = 'website/guide/reference';
const REPORT_DIR = path.join(repo, 'test-results/docs-report');
const REPORT = path.join(repo, 'test-results/docs-report.md');

function step(title, command, args, cwd = repo) {
  console.log(`\n▶ ${title}`);
  const result = spawnSync(command, args, { cwd, stdio: 'inherit' });
  if (result.status !== 0) {
    console.error(
      `\n✖ ${title} failed (exit ${result.status ?? result.signal}).`,
    );
    process.exit(result.status ?? 1);
  }
}

/** A tool under node_modules, run by Node itself. */
const tool = (relative) => path.join(repo, 'node_modules', relative);

const files = (dir) =>
  existsSync(dir)
    ? readdirSync(dir, { recursive: true })
        .map(String)
        .filter((name) => statSync(path.join(dir, name)).isFile())
        .map((name) => name.split(path.sep).join('/'))
    : [];

/** The committed version of a file, or null when HEAD has none. */
function committed(file) {
  try {
    return execFileSync('git', ['show', `HEAD:${file}`], {
      cwd: repo,
      maxBuffer: 64 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'ignore'],
    });
  } catch {
    return null;
  }
}

/** Files under `dir` at HEAD. */
function committedFiles(dir) {
  try {
    return execFileSync('git', ['ls-tree', '-r', '--name-only', 'HEAD', dir], {
      cwd: repo,
      encoding: 'utf8',
    })
      .split('\n')
      .filter(Boolean)
      .map((file) => path.posix.relative(dir, file));
  } catch {
    return [];
  }
}

/** How two PNGs differ: the share of pixels, and a picture of where. */
function compareShots(before, after, out) {
  const a = PNG.sync.read(before);
  const b = PNG.sync.read(after);
  if (a.width !== b.width || a.height !== b.height)
    return {
      share: 1,
      note: `size ${a.width}×${a.height} → ${b.width}×${b.height}`,
    };
  const diff = new PNG({ width: a.width, height: a.height });
  const pixels = pixelmatch(a.data, b.data, diff.data, a.width, a.height, {
    threshold: 0.1,
  });
  mkdirSync(path.dirname(out), { recursive: true });
  writeFileSync(out, PNG.sync.write(diff));
  return { share: pixels / (a.width * a.height), note: '' };
}

const skipPackage = process.argv.includes('--skip-package');

// npm by its own script under Node: no shell, on Windows too.
const npm = process.env.npm_execpath;
if (!npm) {
  console.error('Run this as `npm run docs:refresh`.');
  process.exit(1);
}
const site = path.join(repo, 'website');

// A fresh checkout: the site's own packages first.
if (!existsSync(path.join(site, 'node_modules')))
  step('Installing the site’s packages', process.execPath, [npm, 'ci'], site);

if (!skipPackage)
  step('Packaging the app', process.execPath, [
    tool('@electron-forge/cli/dist/electron-forge.js'),
    'package',
  ]);
// The shots start the Guide's own copy of it (scripts/guide-build.mjs).
step('Copying the Guide’s build', process.execPath, [
  path.join(repo, 'scripts/guide-build.mjs'),
  '--skip-package',
]);

// Every shot made fresh: one a script no longer takes shows as removed.
rmSync(path.join(repo, SHOTS), { recursive: true, force: true });
step('Taking the screenshots (e2e/guides/)', process.execPath, [
  tool('@playwright/test/cli.js'),
  'test',
  '-c',
  'playwright.guides.config.ts',
  '--project=shots',
]);

step('Building the site', process.execPath, [npm, 'run', 'build'], site);
// The site writes its reference pages unformatted; formatted, they compare
// with the committed ones by what they say, and pass `npm run lint`.
step('Formatting the reference pages', process.execPath, [
  tool('oxfmt/bin/oxfmt'),
  '--write',
  `${REFERENCE}/`,
]);

rmSync(REPORT_DIR, { recursive: true, force: true });
const lines = ['# Docs: what changed since the last commit', ''];
let changes = 0;

function compareDir(dir, title, compare) {
  const now = files(path.join(repo, dir));
  const before = committedFiles(dir);
  const added = now.filter((file) => !before.includes(file));
  const removed = before.filter((file) => !now.includes(file));
  const changed = [];
  for (const file of now.filter((name) => before.includes(name))) {
    const old = committed(`${dir}/${file}`);
    const fresh = readFileSync(path.join(repo, dir, file));
    if (old && !old.equals(fresh))
      changed.push([file, compare(file, old, fresh)]);
  }
  changes += added.length + removed.length + changed.length;
  lines.push(`## ${title}`, '');
  if (added.length + removed.length + changed.length === 0) {
    lines.push('Nothing changed.', '');
    return;
  }
  for (const file of added) lines.push(`- **added** \`${file}\``);
  for (const file of removed) lines.push(`- **removed** \`${file}\``);
  for (const [file, detail] of changed)
    lines.push(`- **changed** \`${file}\`${detail ? `: ${detail}` : ''}`);
  lines.push('');
}

compareDir(SHOTS, 'Screenshots', (file, old, fresh) => {
  if (!file.endsWith('.png')) return '';
  const out = path.join(
    REPORT_DIR,
    'shots',
    file.replace(/\.png$/, '.diff.png'),
  );
  const { share, note } = compareShots(old, fresh, out);
  const where = path
    .relative(path.dirname(REPORT), out)
    .split(path.sep)
    .join('/');
  return `${note || `${(share * 100).toFixed(2)}% of pixels`} ([where](${where}))`;
});
compareDir(REFERENCE, 'Reference pages (made from the app)', () => '');

lines.push(
  changes === 0
    ? 'The docs match the committed ones.'
    : `${changes} file(s) differ. Look them over, then commit ${SHOTS}/ and ${REFERENCE}/ with the change that caused them.`,
);
mkdirSync(path.dirname(REPORT), { recursive: true });
writeFileSync(REPORT, `${lines.join('\n')}\n`);
// On GitHub Actions, the run's summary page shows the report.
if (process.env.GITHUB_STEP_SUMMARY)
  writeFileSync(process.env.GITHUB_STEP_SUMMARY, `${lines.join('\n')}\n`, {
    flag: 'a',
  });
console.log(`\n${lines.join('\n')}\n\nReport: ${path.relative(repo, REPORT)}`);
