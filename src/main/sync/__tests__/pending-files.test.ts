// @vitest-environment node
// Pending files on disk: the sweep waits for the outbox to be still, and
// leaves what a waiting op uploads or a text holds.
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createPendingFiles, SWEEP_DELAY, sweepSoon } from '../pending-files';

const id = (n: number) => `local:00000000-0000-4000-8000-00000000000${n}`;

let dir = '';
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  dir = mkdtempSync(path.join(tmpdir(), 'relay-pending-'));
});
afterEach(() => {
  vi.useRealTimers();
  rmSync(dir, { recursive: true, force: true });
});

it('sweeps once the outbox is still, keeping what waits or is held', () => {
  const files = createPendingFiles(dir);
  const onDisk = (n: number) => existsSync(files.pathOf(id(n)) ?? '');
  files.save(id(1), new Uint8Array([1]));
  files.save(id(2), new Uint8Array([2]));
  files.hold(id(3), new Uint8Array([3]), {
    issueKey: 'NW-1',
    name: 'a.png',
    type: 'image/png',
    size: 1,
  });
  const waiting = new Set([id(2)]);
  const sweep = sweepSoon(files, () => waiting);

  sweep.schedule();
  vi.advanceTimersByTime(SWEEP_DELAY - 1);
  // Another change: the wait starts again.
  sweep.schedule();
  vi.advanceTimersByTime(SWEEP_DELAY - 1);
  expect(onDisk(1)).toBe(true);

  vi.advanceTimersByTime(1);
  expect(onDisk(1)).toBe(false);
  expect(onDisk(2)).toBe(true);
  expect(onDisk(3)).toBe(true);
});

it('a stopped sweep never runs', () => {
  const files = createPendingFiles(dir);
  files.save(id(1), new Uint8Array([1]));
  const sweep = sweepSoon(files, () => []);
  sweep.schedule();
  sweep.stop();
  vi.advanceTimersByTime(SWEEP_DELAY);
  expect(existsSync(files.pathOf(id(1)) ?? '')).toBe(true);
});
