// Fails the build if the site holds what must never be public (docs/plans/
// docs-site.md › Public, both sections): keys and tokens, private keys,
// values from the repository's .env files, paths into the private source or
// someone's home folder, private network addresses, and real email
// addresses. Run after `docusaurus build`, over everything it wrote,
// including the search index.

import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const site = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const build = path.join(site, 'build');
const repo = path.resolve(site, '..');

const PATTERNS = [
  ['a private key', /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
  [
    'a GitHub token',
    /\b(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,})/,
  ],
  ['an Anthropic key', /\bsk-ant-[A-Za-z0-9_-]{20,}/],
  ['an OpenAI key', /\bsk-(?:proj-)?[A-Za-z0-9_-]{32,}/],
  ['an Atlassian API token', /\bATATT[A-Za-z0-9_=-]{30,}/],
  ['a Slack token', /\bxox[abprs]-[A-Za-z0-9-]{10,}/],
  ['an AWS key', /\bAKIA[0-9A-Z]{16}\b/],
  ['a bearer token', /\bBearer\s+[A-Za-z0-9._~+/-]{24,}={0,2}/],
  [
    'a path into the source',
    /(?:^|[\s"'`(])(?:\.\.\/)*src\/(?:main|renderer|shared|preload)\//,
  ],
  [
    'a home folder',
    /(?:[A-Za-z]:\\\\?Users\\\\?|\/Users\/|\/home\/)[A-Za-z0-9._-]+/,
  ],
  [
    'a private address',
    /\b(?:10\.\d{1,3}|192\.168|172\.(?:1[6-9]|2\d|3[01]))\.\d{1,3}\.\d{1,3}\b/,
  ],
  [
    'an email address',
    /\b[A-Za-z0-9._%+-]+@(?!example\.(?:com|org|net)\b)[A-Za-z0-9-]+\.[A-Za-z0-9.-]*[A-Za-z]{2,}\b/,
  ],
];

// Text that matches a pattern but is fine to publish, by what it is.
const ALLOWED = [
  // Bundled libraries' own doc comments and licences name their authors.
  /@(?:babel|docusaurus|mdx-js|easyops-cn)\b/,
];

/** Values from the repository's .env files: none may appear anywhere. */
function envValues() {
  return readdirSync(repo)
    .filter((name) => name.startsWith('.env'))
    .flatMap((name) =>
      readFileSync(path.join(repo, name), 'utf8')
        .split(/\r?\n/)
        .map((line) => line.replace(/^\s*(?:export\s+)?[\w.]+\s*=\s*/, ''))
        .map((value) => value.trim().replace(/^(['"])(.*)\1$/, '$2'))
        .filter((value) => value.length >= 8),
    );
}

const files = (dir) =>
  readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    return statSync(full).isDirectory() ? files(full) : [full];
  });

if (!existsSync(build)) {
  console.error('check-secrets: no build/ (run docusaurus build first)');
  process.exit(1);
}

const TEXT = /\.(?:html|js|json|txt|xml|css|map|svg)$/;
const secrets = envValues();
const found = [];
for (const file of files(build).filter((name) => TEXT.test(name))) {
  const text = readFileSync(file, 'utf8');
  const where = path.relative(build, file);
  for (const [what, pattern] of PATTERNS) {
    const global = new RegExp(pattern.source, `${pattern.flags}g`);
    for (const match of text.matchAll(global)) {
      const around = text.slice(
        Math.max(0, match.index - 40),
        match.index + match[0].length + 40,
      );
      if (ALLOWED.some((allowed) => allowed.test(around))) continue;
      found.push(`${where}: ${what}: ${match[0].trim().slice(0, 60)}`);
    }
  }
  for (const value of secrets) {
    if (text.includes(value)) found.push(`${where}: a value from a .env file`);
  }
}

if (found.length > 0) {
  console.error(
    `check-secrets: ${found.length} thing(s) that must not be public:`,
  );
  for (const line of [...new Set(found)].slice(0, 50))
    console.error(`  ${line}`);
  process.exit(1);
}
console.log('check-secrets: nothing private in the site');
