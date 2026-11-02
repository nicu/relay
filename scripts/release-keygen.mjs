// `npm run release:keygen -- <path>`: makes the Ed25519 key that signs
// releases (docs/updates.md › Signing). The private key is written to <path>
// as PKCS#8 PEM encrypted with a passphrase asked twice (aes-256-cbc), never
// inside this repository and never over an existing file; the public key
// (SPKI DER, base64) is printed for RELEASE_PUBLIC_KEYS in
// src/shared/updates.ts.

import { generateKeyPairSync } from 'node:crypto';
import { existsSync, realpathSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { askHidden } from './release-prompt.mjs';

const MIN_PASSPHRASE = 12;
const repo = realpathSync(
  path.resolve(fileURLToPath(import.meta.url), '../..'),
);

/** Whether `file` (resolved, its folder's links followed) is inside the repository. */
function insideRepo(file) {
  const folder = realpathSync(path.dirname(file));
  const fold = (value) =>
    process.platform === 'linux' ? value : value.toLowerCase();
  const relative = path.relative(fold(repo), fold(folder));
  return !relative.startsWith('..') && !path.isAbsolute(relative);
}

function fail(message) {
  console.error(`release:keygen: ${message}`);
  process.exit(1);
}

const given = process.argv[2];
if (!given)
  fail(
    'say where to keep the private key, outside this repository: npm run release:keygen -- ~/relay-keys/release-1.pem',
  );
const file = path.resolve(
  given.replace(
    /^~(?=$|[\\/])/,
    process.env.HOME ?? process.env.USERPROFILE ?? '~',
  ),
);
if (!existsSync(path.dirname(file)))
  fail(`${path.dirname(file)} doesn't exist; make the folder first.`);
if (insideRepo(file))
  fail(
    'the key must live outside the repository, where git can never pick it up.',
  );
if (existsSync(file))
  fail(`${file} exists; pick a new name (keys are never overwritten).`);

const passphrase = await askHidden(
  'Passphrase for the new release key: ',
).catch((error) => fail(error.message));
if (passphrase.length < MIN_PASSPHRASE)
  fail(`use a passphrase of at least ${MIN_PASSPHRASE} characters.`);
const again = await askHidden('The same passphrase again: ').catch((error) =>
  fail(error.message),
);
if (again !== passphrase) fail("the passphrases don't match.");

const { publicKey, privateKey } = generateKeyPairSync('ed25519');
const pem = privateKey.export({
  type: 'pkcs8',
  format: 'pem',
  cipher: 'aes-256-cbc',
  passphrase,
});
// `wx`: refuse a file that appeared meanwhile; readable by its owner only.
writeFileSync(file, pem, { flag: 'wx', mode: 0o600 });

const spki = publicKey
  .export({ type: 'spki', format: 'der' })
  .toString('base64');
console.log(`
Private key (encrypted): ${file}
Back it up (and the passphrase, separately) before you publish with it.

Public key, for RELEASE_PUBLIC_KEYS in src/shared/updates.ts:

  ${spki}

Publish with it: RELAY_RELEASE_KEY=${file} npm run publish
`);
