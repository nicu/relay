// The docs name code that exists (docs/plans/overhaul.md, Phase 1): every
// backticked identifier in docs/*.md that looks like code is looked up in
// src/, e2e/, scripts/, server/ and examples/ (plans in docs/plans/ are left alone:
// they describe what isn't built yet).
//
// Looks like code:
// - a path with a slash and a file extension, or ending in a slash
//   (`src/main/features/write-commands.ts`, `features/`), found from the repo
//   root, from src/, or as the tail of a file's path;
// - a dotted name (`issues.move`, `context.outbound`), found as a chain of
//   names in the code;
// - a camelCase name (`planColumnMove`, `useIssueDetails`), found as a name
//   in the code. A call's arguments are dropped (`checkLink(url)`).
//
// A name it can't find fails it: fix the doc. The lists themselves (every
// command, query, store, settings row, MCP tool) aren't typed here: they're
// docs/reference/, made from the code (npm run docs:reference).
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

const ROOTS = ['src', 'e2e', 'scripts', 'server', 'examples'];
const SKIP = [/^src\/test\/mocks\//, /(^|\/)node_modules\//];

const walk = (dir) =>
  readdirSync(dir, { recursive: true })
    .map((entry) => path.join(dir, String(entry)).split(path.sep).join('/'))
    .filter((file) => !SKIP.some((pattern) => pattern.test(file)));

const all = ROOTS.flatMap(walk);
const files = all.filter((file) => statSync(file).isFile());
const dirs = new Set(all.filter((file) => statSync(file).isDirectory()));
const rootFiles = readdirSync('.').filter((file) => statSync(file).isFile());

// Every name and every chain of names (a.b.c, and its runs a.b, b.c) the
// code holds.
const names = new Set();
const chains = new Set();
for (const file of [...files, ...rootFiles]) {
  if (!/\.(m?[jt]sx?|mts|json|css|sql|html)$/.test(file)) continue;
  const text = readFileSync(file, 'utf8');
  for (const [name] of text.matchAll(/[A-Za-z_$][\w$]*/g)) names.add(name);
  for (const [chain] of text.matchAll(
    /[A-Za-z_$][\w$-]*(?:\.[A-Za-z_$][\w$-]*)+/g,
  )) {
    const parts = chain.split('.');
    for (let from = 0; from < parts.length; from += 1)
      for (let to = from + 2; to <= parts.length; to += 1)
        chains.add(parts.slice(from, to).join('.'));
  }
}

const PATH =
  /^[\w.@-]+(\/[\w.@-]+)*\/([\w.-]+\.[a-z]{1,5})?$|^[\w.@-]+(\/[\w.@-]+)+\.[a-z]{1,5}$/;
/** A file's name alone (`prompts.ts`, `host.test.ts`). */
const FILE_NAME = /^[\w-]+(\.[\w-]+)*\.(m?[jt]sx?|mts|css|json|sql|mjs|cjs)$/;
const DOTTED = /^[a-z_$][\w$]*(\.[A-Za-z_$][\w$-]*)+$/;
/** A table's column (`sync_state.error`): both names are in the code. */
const COLUMN = /^[a-z]+_[a-z_]+\.[a-z_]+$/;
const CAMEL = /^[a-z][a-z0-9]*[A-Z][\w$]*$/;
/** Paths of the running app or the machine, not of the code. */
const NOT_CODE = /^(userData|reference|\.vite|test-results|attachments|~)\//;

/**
 * Names that look like code but aren't the app's: files on the user's machine
 * or in another program's folder, what a build writes, placeholders, and the
 * APIs of Electron and the libraries.
 */
const NOT_CODE_NAMES = new Set([
  // The machine's, another program's, or the demo repository's files.
  '.docker/config.json',
  'accounts.json',
  'credentials.json',
  'gpg.program',
  'mcp.json',
  'northwind/src/app.ts',
  'secrets.json',
  // Written by the build.
  'assistant-worker.cjs',
  // Placeholders.
  'Name.module.css',
  'Name.tsx',
  'registerXxx',
  // Electron's, Electron Forge's and Playwright's.
  'app.setAsDefaultProtocolClient',
  'certificateFile',
  'certificatePassword',
  'osxNotarize',
  'osxSign',
  'shell.writeShortcutLink',
  'test.extend',
  'windowsSign',
]);

/** What kind of code a backticked text names, with the part to look up. */
function codeOf(text) {
  const name = text.replace(/\(.*\)$/s, '').replace(/:\d+(-\d+)?$/, '');
  if (NOT_CODE.test(name) || name.startsWith('http')) return null;
  if (NOT_CODE_NAMES.has(name)) return null;
  if (name.includes('/') && PATH.test(name)) return { kind: 'path', name };
  if (FILE_NAME.test(name)) return { kind: 'path', name };
  if (COLUMN.test(name)) return { kind: 'column', name };
  if (DOTTED.test(name) && !/\.(md|com|org|io|ai|dev|app)$/.test(name))
    return { kind: 'dotted', name };
  if (CAMEL.test(name)) return { kind: 'name', name };
  return null;
}

/** Packages the app depends on (`jira.js`), named like files. */
const manifest = JSON.parse(readFileSync('package.json', 'utf8'));
const DEPENDENCIES = new Set(
  Object.keys({ ...manifest.dependencies, ...manifest.devDependencies }),
);

const pathExists = (name) => {
  const bare = name.replace(/\/$/, '');
  if (existsSync(bare) || existsSync(path.join('src', bare))) return true;
  if (DEPENDENCIES.has(bare)) return true;
  const tail = `/${bare}`;
  return name.endsWith('/')
    ? [...dirs].some((dir) => dir.endsWith(tail))
    : files.some((file) => file.endsWith(tail));
};

const LOOKUP = {
  path: pathExists,
  column: (name) => name.split('.').every((part) => names.has(part)),
  dotted: (name) => chains.has(name),
  name: (name) => names.has(name),
};
const found = ({ kind, name }) => LOOKUP[kind](name);

const docs = readdirSync('docs')
  .filter((file) => file.endsWith('.md'))
  .map((file) => `docs/${file}`);

const problems = [];
let checked = 0;
for (const doc of docs) {
  const text = readFileSync(doc, 'utf8')
    // Fenced code is an example, not a reference.
    .replace(/^```[\s\S]*?^```/gm, '');
  const seen = new Set();
  for (const [, inner] of text.matchAll(/`([^`\n]+)`/g)) {
    const code = codeOf(inner.trim());
    if (!code || seen.has(code.name)) continue;
    seen.add(code.name);
    checked += 1;
    if (found(code)) continue;
    problems.push(
      `${doc}: \`${code.name}\` (a ${code.kind}) isn't in the code: fix the doc`,
    );
  }
}
console.log(`Docs: ${checked} code names checked in ${docs.length} docs.`);
for (const problem of problems) console.error(problem);
if (problems.length > 0) {
  console.error(`\n${problems.length} docs problem(s).`);
  process.exit(1);
}
