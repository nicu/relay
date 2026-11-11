// @vitest-environment node
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createEmbeddingsCache, openEmbeddings } from '../embeddings';

vi.mock('electron', () => {
  throw new Error('The embeddings cache needs no Electron.');
});

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0))
    rmSync(dir, { recursive: true, force: true });
});

const vector = (...values: number[]) => Float32Array.from(values);

describe('the embeddings cache', () => {
  it('keeps vectors per model and text hash, and says which are missing', () => {
    const cache = createEmbeddingsCache(openEmbeddings(':memory:'));
    cache.put('m1', new Map([['h1', vector(0.6, 0.8)]]));
    expect(cache.missing('m1', ['h1', 'h2', 'h2'])).toEqual(['h2']);
    expect(cache.missing('m2', ['h1'])).toEqual(['h1']);
    expect([...(cache.get('m1', ['h1', 'h2']).get('h1') ?? [])]).toEqual([
      vector(0.6, 0.8)[0],
      vector(0.6, 0.8)[1],
    ]);
    expect(cache.get('m1', ['h2']).size).toBe(0);
    expect(cache.count('m1')).toBe(1);
  });

  it('drops vectors no passage uses, and those of other models', () => {
    const cache = createEmbeddingsCache(openEmbeddings(':memory:'));
    cache.put(
      'm1',
      new Map([
        ['keep', vector(1)],
        ['gone', vector(1)],
      ]),
    );
    cache.put('m2', new Map([['x', vector(1)]]));
    expect(cache.prune('m1', new Set(['keep']))).toBe(1);
    expect(cache.count('m1')).toBe(1);
    cache.keepOnly('m1');
    expect(cache.count('m2')).toBe(0);
    cache.keepOnly(null);
    expect(cache.count('m1')).toBe(0);
  });

  it('lives in its own file, kept across opens; another schema starts again empty', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'relay-embeddings-'));
    dirs.push(dir);
    const file = path.join(dir, 'embeddings.db');
    const first = openEmbeddings(file);
    createEmbeddingsCache(first).put('m', new Map([['h', vector(1)]]));
    first.close();
    const second = openEmbeddings(file);
    expect(createEmbeddingsCache(second).count('m')).toBe(1);
    second.exec('PRAGMA user_version = 99');
    second.close();
    expect(createEmbeddingsCache(openEmbeddings(file)).count('m')).toBe(0);
  });
});
