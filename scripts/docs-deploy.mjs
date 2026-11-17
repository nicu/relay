// `npm run docs:deploy`: builds the docs site and pushes it to the releases
// repository's gh-pages branch (docs/updates.md › Secrets in the keychain).
//
// The token is GITHUB_TOKEN, or the `github-token` in the system's secret
// store (`npm run secrets`). It reaches git as an HTTP header through git's
// GIT_CONFIG_* variables, never in a URL or a command's arguments, so neither
// Docusaurus's logs nor the process list show it. Without a token, git
// authenticates as it otherwise would (credential helper, prompt).

import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { secretEnv } from './release-secrets.mjs';

const repo = path.resolve(fileURLToPath(import.meta.url), '../..');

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
// Docusaurus wants a user for its https URL; the header does the signing in.
env.GIT_USER ??= 'x-access-token';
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

// npm by its own script under Node: no shell, on Windows too.
const result = spawnSync(process.execPath, [npm, 'run', 'deploy'], {
  cwd: path.join(repo, 'website'),
  env,
  stdio: 'inherit',
});
process.exit(result.status ?? 1);
