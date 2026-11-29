// Each database's migrations are numbered in turn (docs/data-layer.md ›
// Migrations): no number two files share, none skipped. The app refuses to
// start on such a list (src/main/db/migration-list.ts, the same rule); this
// says so before it's built.
import { readdirSync } from 'node:fs';
import {
  ACCOUNT_PAST,
  migrationName,
  numberingProblems,
} from '../src/main/db/migration-list.ts';

const FOLDERS = [
  ['src/main/db/migrations', {}],
  ['src/main/db/legacy-migrations', ACCOUNT_PAST],
  ['src/main/db/app-migrations', {}],
];

let failed = false;
for (const [folder, past] of FOLDERS) {
  const names = [
    ...new Set(
      readdirSync(folder)
        .filter((file) => /\.(sql|ts)$/.test(file))
        .map(migrationName),
    ),
  ].sort();
  for (const problem of numberingProblems(names, past)) {
    console.error(`${folder}: ${problem}`);
    failed = true;
  }
}
if (failed) process.exit(1);
