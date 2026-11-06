// @vitest-environment node
import { createHash } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import type { BuiltinModel } from '../../../shared/builtin-models';
import {
  downloadModel,
  isModelHostUrl,
  ModelRefused,
  modelOnDisk,
  removeModel,
  type ModelFetcher,
} from '../download';

vi.mock('electron', () => {
  throw new Error('The download manager needs no Electron.');
});

const BYTES = Buffer.from('GGUF'.repeat(4096));
const sha = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');

const MODEL: BuiltinModel = {
  id: 'gemma-3-1b-it',
  label: 'Gemma 3 1B',
  file: 'model.gguf',
  url: 'https://huggingface.co/ggml-org/model/resolve/abc/model.gguf',
  size: BYTES.length,
  sha256: sha(BYTES),
  contextSize: 1024,
  tools: false,
};

const folder = () => mkdtempSync(path.join(tmpdir(), 'relay-models-'));

/**
 * Hugging Face, as far as a download sees it: `bytes` in chunks of 1 KB,
 * a Range from `from` answered with 206 (or ignored, with 200).
 */
function fakeHub(
  bytes = BYTES,
  { ignoreRange = false, redirectTo = null as string | null } = {},
) {
  const asked: { url: string; from: number }[] = [];
  const fetcher: ModelFetcher = async (
    url,
    { from, allowRedirect, signal },
  ) => {
    asked.push({ url, from });
    if (redirectTo && !allowRedirect(redirectTo))
      throw new Error('redirect refused');
    const start = ignoreRange ? 0 : from;
    return {
      status: start > 0 ? 206 : 200,
      body: (async function* () {
        for (let at = start; at < bytes.length; at += 1024) {
          if (signal.aborted) return;
          yield bytes.subarray(at, at + 1024);
        }
      })(),
    };
  };
  return { fetcher, asked };
}

describe('downloading a Built-in model', () => {
  it('lands the checked file under its name, nothing else', async () => {
    const dir = folder();
    const hub = fakeHub();
    const progress: number[] = [];
    const ended = await downloadModel({
      fetcher: hub.fetcher,
      model: MODEL,
      dir,
      signal: new AbortController().signal,
      onProgress: (received) => progress.push(received),
    });
    expect(ended).toBe('ready');
    expect(await readdir(dir)).toEqual(['model.gguf']);
    expect(await readFile(path.join(dir, 'model.gguf'))).toEqual(BYTES);
    expect(progress.at(-1)).toBe(BYTES.length);
    expect(await modelOnDisk(dir, MODEL)).toEqual({
      state: 'ready',
      received: BYTES.length,
    });
  });

  it('pauses with the partial file kept, and resumes from where it was', async () => {
    const dir = folder();
    const hub = fakeHub();
    const stop = new AbortController();
    const paused = await downloadModel({
      fetcher: hub.fetcher,
      model: MODEL,
      dir,
      signal: stop.signal,
      onProgress: (received) => {
        if (received >= 4096) stop.abort();
      },
    });
    expect(paused).toBe('paused');
    expect(await modelOnDisk(dir, MODEL)).toEqual({
      state: 'paused',
      received: 4096,
    });

    const resumed = await downloadModel({
      fetcher: hub.fetcher,
      model: MODEL,
      dir,
      signal: new AbortController().signal,
    });
    expect(resumed).toBe('ready');
    // Only the rest was asked for.
    expect(hub.asked.map(({ from }) => from)).toEqual([0, 4096]);
    expect(await readFile(path.join(dir, 'model.gguf'))).toEqual(BYTES);
  });

  it('pauses when the aborted body throws instead of ending', async () => {
    const dir = folder();
    const stop = new AbortController();
    const fetcher: ModelFetcher = async (_url, { signal }) => ({
      status: 200,
      body: (async function* () {
        yield BYTES.subarray(0, 1024);
        stop.abort();
        if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
      })(),
    });
    expect(
      await downloadModel({ fetcher, model: MODEL, dir, signal: stop.signal }),
    ).toBe('paused');
    expect(await modelOnDisk(dir, MODEL)).toEqual({
      state: 'paused',
      received: 1024,
    });
  });

  it('starts over when the server sends the whole file again', async () => {
    const dir = folder();
    await writeFile(
      path.join(dir, 'model.gguf.partial'),
      BYTES.subarray(0, 2048),
    );
    const ended = await downloadModel({
      fetcher: fakeHub(BYTES, { ignoreRange: true }).fetcher,
      model: MODEL,
      dir,
      signal: new AbortController().signal,
    });
    expect(ended).toBe('ready');
    expect(await readFile(path.join(dir, 'model.gguf'))).toEqual(BYTES);
  });

  it('removes a download whose checksum doesn’t match', async () => {
    const dir = folder();
    const tampered = Buffer.from(BYTES);
    tampered[100] = 0;
    await expect(
      downloadModel({
        fetcher: fakeHub(tampered).fetcher,
        model: MODEL,
        dir,
        signal: new AbortController().signal,
      }),
    ).rejects.toThrow(ModelRefused);
    expect(await readdir(dir)).toEqual([]);
  });

  it('refuses a file bigger than the pinned size', async () => {
    const dir = folder();
    await expect(
      downloadModel({
        fetcher: fakeHub(Buffer.concat([BYTES, BYTES])).fetcher,
        model: MODEL,
        dir,
        signal: new AbortController().signal,
      }),
    ).rejects.toThrow(/bigger/);
    expect(await readdir(dir)).toEqual([]);
  });

  it('keeps the partial file when the network fails, so Try again resumes', async () => {
    const dir = folder();
    const fetcher: ModelFetcher = async () => ({
      status: 200,
      body: (async function* () {
        yield BYTES.subarray(0, 1024);
        throw new Error('connection reset');
      })(),
    });
    await expect(
      downloadModel({
        fetcher,
        model: MODEL,
        dir,
        signal: new AbortController().signal,
      }),
    ).rejects.toThrow('connection reset');
    expect(await modelOnDisk(dir, MODEL)).toEqual({
      state: 'paused',
      received: 1024,
    });
  });

  it('fetches nothing in demo mode, which records it', async () => {
    const dir = folder();
    const ended = await downloadModel({
      fetcher: async () => null,
      model: MODEL,
      dir,
      signal: new AbortController().signal,
    });
    expect(ended).toBe('recorded');
    expect(await readdir(dir)).toEqual([]);
  });

  it('asks only Hugging Face, and follows redirects only within it', async () => {
    const dir = folder();
    await expect(
      downloadModel({
        fetcher: fakeHub().fetcher,
        model: { ...MODEL, url: 'https://example.com/model.gguf' },
        dir,
        signal: new AbortController().signal,
      }),
    ).rejects.toThrow(ModelRefused);
    await expect(
      downloadModel({
        fetcher: fakeHub(BYTES, { redirectTo: 'https://evil.example/x' })
          .fetcher,
        model: MODEL,
        dir,
        signal: new AbortController().signal,
      }),
    ).rejects.toThrow('redirect refused');
  });

  it('removes the model and any partial file', async () => {
    const dir = folder();
    await writeFile(path.join(dir, 'model.gguf'), BYTES);
    await writeFile(path.join(dir, 'model.gguf.partial'), BYTES);
    await removeModel(dir, MODEL);
    expect(await readdir(dir)).toEqual([]);
    expect(await modelOnDisk(dir, MODEL)).toEqual({
      state: 'absent',
      received: 0,
    });
  });
});

describe('the hosts a model comes from', () => {
  it.each([
    ['https://huggingface.co/ggml-org/x/resolve/abc/x.gguf', true],
    ['https://us.aws.cdn.hf.co/xet-bridge-us/abc', true],
    ['https://cas-bridge.xethub.hf.co/abc', true],
    ['https://cdn-lfs.huggingface.co/abc', true],
    ['http://huggingface.co/x', false],
    ['https://huggingface.co:8443/x', false],
    ['https://user@huggingface.co/x', false],
    ['https://huggingface.co.evil.example/x', false],
    ['https://nothf.co/x', false],
    ['not a url', false],
  ])('%s → %s', (url, allowed) => {
    expect(isModelHostUrl(url)).toBe(allowed);
  });
});
