// `npm run publish`: make, sign and upload a release (docs/updates.md ›
// Signing). Asks the release key's passphrase first (or reads
// RELAY_RELEASE_KEY_PASSPHRASE) and checks it opens the key, so a wrong one
// fails before the build; then runs `electron-forge publish`, whose postMake
// hook signs (forge.config.mts). Without RELAY_RELEASE_KEY it refuses,
// unless RELAY_UNSIGNED=1.

import { spawn } from 'node:child_process';
import { createPrivateKey } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { askHidden } from './release-prompt.mjs';

const repo = path.resolve(fileURLToPath(import.meta.url), '../..');
const env = { ...process.env, RELAY_PUBLISHING: '1' };

function fail(message) {
  console.error(`publish: ${message}`);
  process.exit(1);
}

if (env.RELAY_RELEASE_KEY) {
  let pem;
  try {
    pem = readFileSync(env.RELAY_RELEASE_KEY, 'utf8');
  } catch {
    fail(`can't read the release key at ${env.RELAY_RELEASE_KEY}.`);
  }
  env.RELAY_RELEASE_KEY_PASSPHRASE ??= await askHidden(
    'Release key passphrase: ',
  ).catch((error) =>
    fail(`${error.message} Or set RELAY_RELEASE_KEY_PASSPHRASE.`),
  );
  try {
    createPrivateKey({
      key: pem,
      format: 'pem',
      passphrase: env.RELAY_RELEASE_KEY_PASSPHRASE,
    });
  } catch {
    fail("the passphrase doesn't open the release key.");
  }
} else if (env.RELAY_UNSIGNED === '1') {
  console.warn(
    '\n!!! RELAY_UNSIGNED=1: publishing WITHOUT a signature. Apps holding a release key will refuse this release. !!!\n',
  );
} else {
  fail(
    'set RELAY_RELEASE_KEY to the release signing key (docs/updates.md › Signing), or RELAY_UNSIGNED=1 to publish unsigned.',
  );
}

// Forge's CLI by its path under Node itself: no shell, so nothing in the
// arguments is interpreted.
const forge = path.join(
  repo,
  'node_modules/@electron-forge/cli/dist/electron-forge.js',
);
const child = spawn(
  process.execPath,
  [forge, 'publish', ...process.argv.slice(2)],
  { cwd: repo, env, stdio: 'inherit' },
);
child.on('exit', (code) => process.exit(code ?? 1));
