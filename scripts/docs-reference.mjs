// `npm run docs:reference`: writes docs/reference/ from the definitions
// (scripts/reference/pages.ts, docs/plans/foundations.md › Phase 7).
// `--check` (run by `npm run lint`) writes nothing and fails when a page
// is stale, missing, or one is there that nothing makes, as `oxfmt --check`
// does for formatting: the fix is to run it without `--check`.
//
// The pages are TypeScript's to make, so it runs them through Vite's module
// runner, which the build already has: no other TypeScript runner.

import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';
import { runnerImport } from 'vite';

const OUT = 'docs/reference';
const check = process.argv.includes('--check');

// node:sqlite warns that it's experimental when the tools' imports load it.
process.removeAllListeners('warning');

const { module } = await runnerImport('./scripts/reference/pages.ts', {
  configFile: false,
  logLevel: 'error',
});
const pages = module.referencePages();

const there = existsSync(OUT)
  ? readdirSync(OUT).filter((file) => file.endsWith('.md'))
  : [];
const stale = [
  ...Object.entries(pages)
    .filter(([file, text]) => {
      const at = path.join(OUT, file);
      return !existsSync(at) || readFileSync(at, 'utf8') !== text;
    })
    .map(([file]) => file),
  ...there.filter((file) => !(file in pages)),
];

if (check) {
  if (stale.length > 0) {
    console.error(
      `Reference: ${stale.map((file) => path.join(OUT, file)).join(', ')} out of date. Run npm run docs:reference.`,
    );
    process.exit(1);
  }
  console.log(`Reference: ${Object.keys(pages).length} pages current.`);
} else {
  mkdirSync(OUT, { recursive: true });
  for (const file of there) if (!(file in pages)) rmSync(path.join(OUT, file));
  for (const [file, text] of Object.entries(pages))
    writeFileSync(path.join(OUT, file), text);
  console.log(
    stale.length > 0
      ? `Reference: wrote ${stale.join(', ')}.`
      : 'Reference: nothing changed.',
  );
}
