// @vitest-environment node
import { generateKeyPairSync } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { assetName, parseManifest } from '../manifest';
import {
  addReleaseManifests,
  checkRelease,
  loadSigningKey,
  publicKeyBase64,
  signingPlan,
  type MadeRelease,
} from '../sign';
import { verifyManifest } from '../verify';

vi.mock('electron', () => {
  throw new Error('Signing a release needs no Electron.');
});

/** A throwaway key as release:keygen writes it: encrypted PKCS#8 PEM. */
function releaseKey(passphrase = 'correct horse battery') {
  const { privateKey } = generateKeyPairSync('ed25519');
  const pem = privateKey
    .export({ type: 'pkcs8', format: 'pem', cipher: 'aes-256-cbc', passphrase })
    .toString();
  const key = loadSigningKey(pem, passphrase);
  return { pem, key, spki: publicKeyBase64(key) };
}

let folder: string;
let made: MadeRelease[];
beforeEach(async () => {
  folder = await mkdtemp(path.join(tmpdir(), 'relay-sign-'));
  const squirrel = path.join(folder, 'squirrel.windows', 'x64');
  await mkdir(squirrel, { recursive: true });
  const files = {
    RELEASES: 'a'.repeat(40) + ' relay-1.2.0-full.nupkg 3\n',
    'relay-1.2.0-full.nupkg': 'pkg',
    'Relay-1.2.0 Setup.exe': 'setup',
  };
  for (const [name, text] of Object.entries(files))
    await writeFile(path.join(squirrel, name), text);
  made = [
    {
      platform: 'win32',
      arch: 'x64',
      packageJSON: { version: '1.2.0' },
      artifacts: Object.keys(files).map((name) => path.join(squirrel, name)),
    },
  ];
});
afterEach(() => rm(folder, { recursive: true, force: true }));

describe('signing at publish', () => {
  it('refuses to publish without a key unless told to', () => {
    expect(signingPlan({}, true).kind).toBe('refuse');
    expect(signingPlan({ RELAY_UNSIGNED: '1' }, true)).toEqual({
      kind: 'unsigned',
      loud: true,
    });
    expect(signingPlan({}, false)).toEqual({ kind: 'unsigned', loud: false });
    expect(signingPlan({ RELAY_RELEASE_KEY: '/keys/a.pem' }, true).kind).toBe(
      'refuse',
    );
    expect(
      signingPlan(
        { RELAY_RELEASE_KEY: '/keys/a.pem', RELAY_RELEASE_KEY_PASSPHRASE: 'p' },
        true,
      ),
    ).toEqual({ kind: 'sign', keyFile: '/keys/a.pem', passphrase: 'p' });
  });

  it('opens the key only with its passphrase', () => {
    const { pem } = releaseKey('the right one');
    expect(() => loadSigningKey(pem, 'a wrong one')).toThrow();
  });

  it('lists every file under GitHub’s name and signs the exact bytes', async () => {
    const { key, spki } = releaseKey();
    const results = await addReleaseManifests(made, key);
    const [manifestFile] = results[0].artifacts.filter((file) =>
      file.endsWith('release-win32-x64.json'),
    );
    const bytes = await readFile(manifestFile);
    const signature = await readFile(`${manifestFile}.sig`, 'utf8');
    const manifest = verifyManifest(bytes, signature, [spki], {
      version: '1.2.0',
      platform: 'win32',
      arch: 'x64',
    });
    expect(manifest.files.map((file) => file.name)).toEqual([
      'RELEASES',
      'relay-1.2.0-full.nupkg',
      'Relay-1.2.0.Setup.exe',
    ]);
    expect(parseManifest(bytes.toString())?.files[2].size).toBe(5);
    await expect(checkRelease(results, [spki], {})).resolves.toBeUndefined();
  });

  it('refuses to upload what differs from the signed manifest', async () => {
    const { key, spki } = releaseKey();
    const results = await addReleaseManifests(made, key);
    await writeFile(made[0].artifacts[1], 'bad');
    await expect(checkRelease(results, [spki], {})).rejects.toThrow(
      'doesn’t match its signed checksum',
    );
  });

  it('refuses to upload unsigned, or signed by a key the app doesn’t hold', async () => {
    const unsigned = await addReleaseManifests(made, null);
    const listed = releaseKey();
    await expect(checkRelease(unsigned, [listed.spki], {})).rejects.toThrow(
      'no signed release-win32-x64.json',
    );
    await expect(
      checkRelease(unsigned, [listed.spki], { RELAY_UNSIGNED: '1' }),
    ).resolves.toBeUndefined();
    await expect(checkRelease(unsigned, [], {})).rejects.toThrow('empty');
  });

  it('names assets as GitHub does', () => {
    expect(assetName('C:\\out\\Relay-1.2.0 Setup.exe')).toBe(
      'Relay-1.2.0.Setup.exe',
    );
    expect(assetName('/out/Relay-darwin-arm64-1.2.0.zip')).toBe(
      'Relay-darwin-arm64-1.2.0.zip',
    );
  });
});
