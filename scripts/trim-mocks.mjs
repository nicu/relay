// typemockr follows imports out of the data models, into registries and
// unions it can't express. The builders tests use are sound; what it wrote
// for those isn't type-checked, and the registries' files are dropped.
import { readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const ROOT = 'src/test/mocks';
rmSync(`${ROOT}/queries.mock.ts`, { force: true });
rmSync(`${ROOT}/src/shared/commands.mock.ts`, { force: true });

for (const entry of readdirSync(ROOT, { recursive: true })) {
  const file = path.join(ROOT, String(entry));
  if (!file.endsWith('.mock.ts')) continue;
  writeFileSync(file, `// @ts-nocheck\n${readFileSync(file, 'utf8')}`);
}
