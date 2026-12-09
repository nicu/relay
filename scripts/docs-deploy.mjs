// `npm run docs:deploy`: builds the docs site and pushes it to gh-pages of
// Relay's repository (docs/updates.md › Secrets in the keychain), as one
// commit that replaces the branch: the site has no history to keep, and the
// clips would pile up in it.
//
// The clips aren't in git (`npm run docs:clips` makes them here), so it
// refuses while a page's clip is missing, rather than publish a guide
// without it.
//
// The token is GITHUB_TOKEN, or the `github-token` in the system's secret
// store (`npm run secrets`). It reaches git as an HTTP header through git's
// GIT_CONFIG_* variables, never in a URL or a command's arguments, so neither
// git's output nor the process list show it. Without a token, git
// authenticates as it otherwise would (credential helper, prompt).

import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { secretEnv } from './release-secrets.mjs';

const repo = path.resolve(fileURLToPath(import.meta.url), '../..');
const site = path.join(repo, 'website');
const REMOTE = 'https://github.com/nicu/relay.git';

const npm = process.env.npm_execpath;
if (!npm) {
  console.error('Run this as `npm run docs:deploy`.');
  process.exit(1);
}

let token;
try {
  token = process.env.GITHUB_TOKEN ?? secretEnv(['github-token']).GITHUB_TOKEN;
} catch (error) {
  console.error(`docs:deploy: can't read the secret store: ${error.message}`);
  process.exit(1);
}

const env = { ...process.env };
if (token) {
  const basic = Buffer.from(`x-access-token:${token}`).toString('base64');
  const index = Number(env.GIT_CONFIG_COUNT ?? 0);
  env.GIT_CONFIG_COUNT = String(index + 1);
  env[`GIT_CONFIG_KEY_${index}`] = 'http.https://github.com/.extraheader';
  env[`GIT_CONFIG_VALUE_${index}`] = `AUTHORIZATION: basic ${basic}`;
  // Fail rather than wait on a prompt if the token is refused.
  env.GIT_TERMINAL_PROMPT = '0';
} else {
  console.warn(
    'docs:deploy: no GITHUB_TOKEN and none stored (`npm run secrets -- set github-token`); git signs in as it otherwise would.',
  );
}

// Every clip a page shows, with its poster.
const pages = readdirSync(path.join(site, 'guide'), { recursive: true })
  .map(String)
  .filter((name) => name.endsWith('.mdx'));
const missing = new Set();
for (const page of pages) {
  const text = readFileSync(path.join(site, 'guide', page), 'utf8');
  for (const [, name] of text.matchAll(/<Clip\s[^>]*?name="([^"]+)"/g)) {
    for (const ext of ['mp4', 'jpg']) {
      const file = `static/clips/${name}.${ext}`;
      if (!existsSync(path.join(site, file))) missing.add(file);
    }
  }
}
if (missing.size) {
  console.error(
    `docs:deploy: ${missing.size} clip file(s) missing; record them with \`npm run docs:clips\`:\n  ${[...missing].join('\n  ')}`,
  );
  process.exit(1);
}

function run(command, args, cwd) {
  const result = spawnSync(command, args, { cwd, env, stdio: 'inherit' });
  if (result.status !== 0) process.exit(result.status ?? 1);
}

// npm by its own script under Node: no shell, on Windows too.
run(process.execPath, [npm, 'run', 'build'], site);

// The build as the branch's only commit.
const build = path.join(site, 'build');
writeFileSync(path.join(build, '.nojekyll'), '');
const git = (...args) => run('git', args, build);
git('init', '--quiet', '--initial-branch=gh-pages');
git('add', '--all');
const head = spawnSync('git', ['rev-parse', '--short', 'HEAD'], {
  cwd: repo,
  encoding: 'utf8',
}).stdout.trim();
git('commit', '--quiet', '-m', `Docs site from ${head}`);
git('push', '--force', '--quiet', REMOTE, 'gh-pages');
console.log('docs:deploy: live at https://nicu.github.io/relay/');
