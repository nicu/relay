// @vitest-environment node
import {
  existsSync,
  mkdtempSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_PREFERENCES } from '../../../shared/settings';
import { createAttachmentCache, MB, PRUNE_DELAY } from '../cache';

vi.mock('electron', () => {
  throw new Error('The attachment cache must not import electron.');
});

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), 'relay-cache-'));
});
afterEach(() => {
  vi.useRealTimers();
  rmSync(dir, { recursive: true, force: true });
});

function setup() {
  const prefs = { ...DEFAULT_PREFERENCES };
  const changed = vi.fn();
  const cache = createAttachmentCache({ dir, prefs: () => prefs, changed });
  const put = (id: string, bytes: number, viewedDaysAgo = 0) => {
    const file = cache.fileOf(id, 'full');
    writeFileSync(file, new Uint8Array(bytes));
    const at = new Date(Date.now() - viewedDaysAgo * 24 * 60 * 60 * 1000);
    utimesSync(file, at, at);
    return file;
  };
  return { cache, prefs, changed, put };
}

describe('the attachment cache', () => {
  it('counts what it holds, not downloads in progress or temporary videos', () => {
    const { cache, put } = setup();
    put('1', 10);
    writeFileSync(path.join(dir, '2-full.part'), new Uint8Array(100));
    writeFileSync(cache.tempFile('3'), new Uint8Array(100));
    expect(cache.stats()).toEqual({ bytes: 10, files: 1 });
  });

  it('clears everything but downloads in progress', () => {
    const { cache, put, changed } = setup();
    const file = put('1', 10);
    const part = path.join(dir, '2-full.part');
    writeFileSync(part, new Uint8Array(10));
    const temp = cache.tempFile('3');
    writeFileSync(temp, new Uint8Array(10));
    cache.clearAll();
    expect(existsSync(file)).toBe(false);
    expect(existsSync(temp)).toBe(false);
    expect(existsSync(part)).toBe(true);
    expect(changed).toHaveBeenCalled();
  });

  it('removes by what a clear keeps', () => {
    const { cache, put } = setup();
    const small = put('1', 10);
    const large = put('2', 100);
    cache.remove((entry) => entry.size <= 50);
    expect(existsSync(small)).toBe(true);
    expect(existsSync(large)).toBe(false);
  });

  it('prunes what’s past the keep window', () => {
    const { cache, put, prefs } = setup();
    prefs.keepDays = 7;
    const recent = put('1', 10, 1);
    const old = put('2', 10, 8);
    cache.pruneSafely();
    expect(existsSync(recent)).toBe(true);
    expect(existsSync(old)).toBe(false);
  });

  it('prunes the least recently viewed past the size limit', () => {
    const { cache, put, prefs } = setup();
    Object.assign(prefs, { attachmentsMaxMB: 1 });
    const newest = put('1', 0.6 * MB, 1);
    const older = put('2', 0.6 * MB, 2);
    cache.pruneSafely();
    expect(existsSync(newest)).toBe(true);
    expect(existsSync(older)).toBe(false);
  });

  it('empties itself with caching off', () => {
    const { cache, put, prefs } = setup();
    const file = put('1', 10);
    prefs.cacheAttachments = false;
    cache.pruneSafely();
    expect(existsSync(file)).toBe(false);
  });

  it('removes temporary videos unwatched for an hour', () => {
    const { cache } = setup();
    const stale = cache.tempFile('1');
    const watched = cache.tempFile('2');
    writeFileSync(stale, new Uint8Array(1));
    writeFileSync(watched, new Uint8Array(1));
    const hours = new Date(Date.now() - 2 * 60 * 60 * 1000);
    utimesSync(stale, hours, hours);
    cache.pruneSafely();
    expect(existsSync(stale)).toBe(false);
    expect(existsSync(watched)).toBe(true);
  });

  it('checks the limits once, a while after a write', () => {
    vi.useFakeTimers();
    const { cache, changed } = setup();
    cache.pruneSoon();
    cache.pruneSoon();
    vi.advanceTimersByTime(PRUNE_DELAY);
    expect(changed).toHaveBeenCalledTimes(1);
  });

  it('leaves no temporary video across launches', () => {
    const { cache } = setup();
    const temp = cache.tempFile('1');
    writeFileSync(temp, new Uint8Array(1));
    setup();
    expect(existsSync(temp)).toBe(false);
  });
});
