// typemockr follows imports out of the data models, into registries and
// unions it can't express. The builders tests use are sound; what it wrote
// for those isn't type-checked, and the registries' files are dropped.
//
// `--clean`, before typemockr runs: the folder goes, so a mock whose source
// is gone (a removed feature's) goes with it instead of lingering.
import {
  existsSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';

const ROOT = 'src/test/mocks';
const HEADER = '// @ts-nocheck\n';

if (process.argv.includes('--clean')) {
  rmSync(ROOT, { recursive: true, force: true });
} else if (existsSync(ROOT)) {
  rmSync(`${ROOT}/queries.mock.ts`, { force: true });
  rmSync(`${ROOT}/src/shared/commands.mock.ts`, { force: true });

  for (const entry of readdirSync(ROOT, { recursive: true })) {
    const file = path.join(ROOT, String(entry));
    if (!file.endsWith('.mock.ts')) continue;
    const text = readFileSync(file, 'utf8');
    // Once: a file typemockr left as it was keeps the one it has.
    if (!text.startsWith(HEADER)) writeFileSync(file, HEADER + text);
  }
}
