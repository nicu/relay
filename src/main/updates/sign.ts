// Signing a release at publish (docs/updates.md › Signing): Forge's postMake
// hook (forge.config.mts) writes each platform's manifest of what it built
// and, with the release key, its Ed25519 signature, both uploaded with the
// rest. Node only; the app never loads this.

import {
  createPrivateKey,
  createPublicKey,
  sign,
  type KeyObject,
} from 'node:crypto';
import { readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import {
  assetName,
  manifestName,
  serializeManifest,
  signatureName,
  type ReleaseManifest,
} from './manifest';
import {
  manifestEntry,
  sha256File,
  verifyFile,
  verifyManifest,
} from './verify';

/** What `make` built for one platform and CPU (Forge's make result). */
export interface MadeRelease {
  platform: string;
  arch: string;
  artifacts: string[];
  packageJSON: { version: string };
}

/**
 * How this run treats signing:
 * - `sign`: with the key at `keyFile` (RELAY_RELEASE_KEY) and its passphrase.
 * - `unsigned`: no signature; `loud` when publishing (RELAY_UNSIGNED=1).
 * - `refuse`: stop before anything uploads.
 */
export type SigningPlan =
  | { kind: 'sign'; keyFile: string; passphrase: string }
  | { kind: 'unsigned'; loud: boolean }
  | { kind: 'refuse'; message: string };

/** The plan for `env`; `publishing` when this run uploads (`npm run publish`). */
export function signingPlan(
  env: Record<string, string | undefined>,
  publishing: boolean,
): SigningPlan {
  const keyFile = env.RELAY_RELEASE_KEY;
  if (keyFile) {
    const passphrase = env.RELAY_RELEASE_KEY_PASSPHRASE;
    if (!passphrase)
      return {
        kind: 'refuse',
        message:
          'RELAY_RELEASE_KEY is set but not its passphrase: run `npm run publish`, which asks for it, or set RELAY_RELEASE_KEY_PASSPHRASE.',
      };
    return { kind: 'sign', keyFile, passphrase };
  }
  if (env.RELAY_UNSIGNED === '1') return { kind: 'unsigned', loud: true };
  if (publishing)
    return {
      kind: 'refuse',
      message:
        'No release key: set RELAY_RELEASE_KEY to the signing key (docs/updates.md › Signing), or RELAY_UNSIGNED=1 to publish a release apps with a key will refuse.',
    };
  return { kind: 'unsigned', loud: false };
}

/** The Ed25519 private key in an encrypted PKCS#8 PEM. Throws on a wrong passphrase. */
export function loadSigningKey(pem: string, passphrase: string): KeyObject {
  const key = createPrivateKey({ key: pem, format: 'pem', passphrase });
  if (key.asymmetricKeyType !== 'ed25519')
    throw new Error('The release key isn’t an Ed25519 key.');
  return key;
}

/** A key's public half as the app lists it: SPKI DER, base64. */
export const publicKeyBase64 = (key: KeyObject) =>
  createPublicKey(key)
    .export({ type: 'spki', format: 'der' })
    .toString('base64');

/** Ed25519 over the exact bytes, base64. */
export const signBytes = (bytes: Uint8Array, key: KeyObject) =>
  sign(null, bytes, key).toString('base64');

/** The manifest of one platform's files: each one's asset name, size and SHA-256. */
export async function createManifest(
  made: MadeRelease,
): Promise<ReleaseManifest> {
  const files = await Promise.all(
    made.artifacts.map(async (file) => ({
      name: assetName(file),
      size: (await stat(file)).size,
      sha256: await sha256File(file),
    })),
  );
  return {
    version: made.packageJSON.version,
    platform: made.platform,
    arch: made.arch,
    files,
  };
}

/**
 * Forge's postMake: for each platform and CPU built, `release-<platform>-<arch>.json`
 * (and with a key its `.sig`) beside the first artifact, added to the
 * results so the publisher uploads them with the rest.
 */
export async function addReleaseManifests<Made extends MadeRelease>(
  results: Made[],
  key: KeyObject | null,
): Promise<Made[]> {
  const groups = new Map<string, Made[]>();
  for (const result of results) {
    const id = `${result.platform}-${result.arch}`;
    groups.set(id, [...(groups.get(id) ?? []), result]);
  }
  for (const group of groups.values()) {
    const [first] = group;
    const artifacts = group.flatMap((result) => result.artifacts);
    if (!artifacts.length) continue;
    const manifest = await createManifest({ ...first, artifacts });
    const bytes = Buffer.from(serializeManifest(manifest), 'utf8');
    const file = path.join(
      path.dirname(artifacts[0]),
      manifestName(first.platform, first.arch),
    );
    await writeFile(file, bytes);
    first.artifacts.push(file);
    if (key) {
      await writeFile(signatureName(file), `${signBytes(bytes, key)}\n`);
      first.artifacts.push(signatureName(file));
    }
  }
  return results;
}

/**
 * The publisher's check before anything uploads, however publish was run
 * (`--from-make` skips postMake): each platform's manifest and signature are
 * there, the signature is one of `keys`', and every artifact is what the
 * manifest lists. RELAY_UNSIGNED=1 lets an unsigned release through.
 */
export async function checkRelease(
  results: MadeRelease[],
  keys: readonly string[],
  env: Record<string, string | undefined>,
) {
  if (env.RELAY_UNSIGNED === '1') return;
  if (!keys.length)
    throw new Error(
      'RELEASE_PUBLIC_KEYS (src/shared/updates.ts) is empty: add the release key’s public key, or set RELAY_UNSIGNED=1.',
    );
  const ids = new Set(
    results.map((result) => `${result.platform}-${result.arch}`),
  );
  for (const id of ids) {
    const group = results.filter(
      (result) => `${result.platform}-${result.arch}` === id,
    );
    const [first] = group;
    const artifacts = group.flatMap((result) => result.artifacts);
    const name = manifestName(first.platform, first.arch);
    const manifestFile = artifacts.find((file) => path.basename(file) === name);
    const signatureFile = artifacts.find(
      (file) => path.basename(file) === signatureName(name),
    );
    if (!manifestFile || !signatureFile)
      throw new Error(
        `${id} has no signed ${name}: publish with \`npm run publish\` and RELAY_RELEASE_KEY.`,
      );
    const manifest = verifyManifest(
      await readFile(manifestFile),
      await readFile(signatureFile, 'utf8'),
      keys,
      {
        version: first.packageJSON.version,
        platform: first.platform,
        arch: first.arch,
      },
    );
    for (const file of artifacts) {
      if (file === manifestFile || file === signatureFile) continue;
      await verifyFile(file, manifestEntry(manifest, assetName(file)));
    }
  }
}
