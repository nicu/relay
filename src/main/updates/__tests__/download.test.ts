// @vitest-environment node
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  downloadAsset,
  fetchSmall,
  isReleaseAssetUrl,
  type Fetcher,
} from '../download';
import { UpdateRefused } from '../verify';

vi.mock('electron', () => {
  throw new Error('Downloading a release needs no Electron.');
});

const URL_ON_GITHUB =
  'https://github.com/nicu/relay-releases/releases/download/v1.2.0/Relay.zip';
const BODY = Buffer.from('the whole app');
const SHA = createHash('sha256').update(BODY).digest('hex');

async function* chunks(...parts: Buffer[]) {
  for (const part of parts) yield new Uint8Array(part);
}

/** A fake GitHub: redirects through `hops` (each asked first), then answers `body`. */
function fakeGitHub(options: { hops?: string[]; body?: Buffer[] } = {}) {
  const asked: string[] = [];
  const fetcher: Fetcher = async (url, allowRedirect) => {
    asked.push(url);
    for (const hop of options.hops ?? []) {
      if (!allowRedirect(hop))
        throw new UpdateRefused('The update was redirected away from GitHub.');
      asked.push(hop);
    }
    return { status: 200, body: chunks(...(options.body ?? [BODY])) };
  };
  return { fetcher, asked };
}

let folder: string;
let file: string;
beforeEach(async () => {
  folder = await mkdtemp(path.join(tmpdir(), 'relay-download-'));
  file = path.join(folder, 'Relay.zip');
});
afterEach(() => rm(folder, { recursive: true, force: true }));

describe('where an update may come from', () => {
  it.each([
    URL_ON_GITHUB,
    'https://objects.githubusercontent.com/github-production-release-asset/1',
    'https://release-assets.githubusercontent.com/github-production-release-asset/1',
  ])('takes %s', (url) => expect(isReleaseAssetUrl(url)).toBe(true));

  it.each([
    'http://github.com/nicu/relay-releases/releases/download/v1/Relay.zip',
    'https://github.com.evil.example/Relay.zip',
    'https://evil.example/Relay.zip',
    'https://user@github.com/Relay.zip',
    'https://github.com:8443/Relay.zip',
    'file:///tmp/Relay.zip',
    'not a url',
  ])('refuses %s', (url) => expect(isReleaseAssetUrl(url)).toBe(false));

  it('refuses a redirect off GitHub’s hosts', async () => {
    const github = fakeGitHub({ hops: ['https://evil.example/Relay.zip'] });
    await expect(
      downloadAsset({
        fetcher: github.fetcher,
        url: URL_ON_GITHUB,
        file,
        expected: { size: BODY.length, sha256: SHA },
      }),
    ).rejects.toThrow('redirected away from GitHub');
    expect(existsSync(file)).toBe(false);
  });

  it('follows a redirect to GitHub’s file host', async () => {
    const github = fakeGitHub({
      hops: ['https://release-assets.githubusercontent.com/asset/1'],
    });
    await downloadAsset({
      fetcher: github.fetcher,
      url: URL_ON_GITHUB,
      file,
      expected: { size: BODY.length, sha256: SHA },
    });
    expect(await readFile(file)).toEqual(BODY);
  });

  it('never asks for a link off GitHub at all', async () => {
    const github = fakeGitHub();
    await expect(
      fetchSmall(github.fetcher, 'https://evil.example/release.json'),
    ).rejects.toThrow(UpdateRefused);
    expect(github.asked).toEqual([]);
  });
});

describe('downloading an update', () => {
  it('writes the file only once its size and SHA-256 match, flagged first', async () => {
    const prepared: string[] = [];
    const progress: number[] = [];
    await downloadAsset({
      fetcher: fakeGitHub({ body: [BODY.subarray(0, 4), BODY.subarray(4)] })
        .fetcher,
      url: URL_ON_GITHUB,
      file,
      expected: { size: BODY.length, sha256: SHA },
      onProgress: (fraction) => progress.push(fraction),
      prepare: async (partial) => {
        prepared.push(partial);
        expect(existsSync(file)).toBe(false);
      },
    });
    expect(await readFile(file)).toEqual(BODY);
    expect(prepared).toEqual([`${file}.partial`]);
    expect(progress.at(-1)).toBe(1);
    expect(existsSync(`${file}.partial`)).toBe(false);
  });

  it('never trusts a partial file left from before', async () => {
    await writeFile(`${file}.partial`, 'planted');
    await downloadAsset({
      fetcher: fakeGitHub().fetcher,
      url: URL_ON_GITHUB,
      file,
      expected: { size: BODY.length, sha256: SHA },
    });
    expect(await readFile(file)).toEqual(BODY);
  });

  it('downloads again over a file of the same name and size', async () => {
    await writeFile(file, 'x'.repeat(BODY.length));
    await downloadAsset({
      fetcher: fakeGitHub().fetcher,
      url: URL_ON_GITHUB,
      file,
      expected: { size: BODY.length, sha256: SHA },
    });
    expect(await readFile(file)).toEqual(BODY);
  });

  it.each([
    ['a different file', [Buffer.from('the wrong app')], 'signed checksum'],
    ['a cut-off file', [BODY.subarray(0, 5)], 'incomplete'],
    ['a longer file', [BODY, Buffer.from('!')], 'bigger than its release says'],
  ])('refuses %s and leaves nothing behind', async (_name, body, message) => {
    await expect(
      downloadAsset({
        fetcher: fakeGitHub({ body }).fetcher,
        url: URL_ON_GITHUB,
        file,
        expected: { size: BODY.length, sha256: SHA },
      }),
    ).rejects.toThrow(message);
    expect(existsSync(file)).toBe(false);
    expect(existsSync(`${file}.partial`)).toBe(false);
  });

  it('refuses a small file past its limit', async () => {
    await expect(
      fetchSmall(
        fakeGitHub({ body: [Buffer.alloc(300 * 1024)] }).fetcher,
        URL_ON_GITHUB,
      ),
    ).rejects.toThrow('too big');
  });
});
