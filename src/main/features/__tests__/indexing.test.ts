// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { INDEX_CHUNK, registerIndexing } from '../indexing';

vi.mock('electron', () => {
  throw new Error('Indexing must not import electron.');
});

/** An index with `dirty` issues waiting; each catch-up takes up to `limit`. */
const index = (dirty: number) => {
  const state = { dirty };
  return {
    state,
    catchUp: vi.fn((limit = -1) => {
      const done = limit < 0 ? state.dirty : Math.min(limit, state.dirty);
      state.dirty -= done;
      return done;
    }),
  };
};

function setup(searchDirty: number, mentionsDirty: number) {
  const ticks: (() => void)[] = [];
  const listeners: (() => void)[] = [];
  /** A write marked issues to index again, as the triggers do. */
  const mark = () => {
    for (const listener of listeners) listener();
  };
  const search = index(searchDirty);
  const mentions = index(mentionsDirty);
  const errors = { record: vi.fn(() => null) };
  registerIndexing({
    marked: (listener) => void listeners.push(listener),
    search,
    mentions,
    errors,
    schedule: (work) => ticks.push(work),
  });
  const runTicks = () => {
    let count = 0;
    while (ticks.length > 0) {
      ticks.shift()?.();
      count++;
    }
    return count;
  };
  return { mark, search, mentions, errors, runTicks };
}

describe('the indexing job', () => {
  it('catches up a chunk per tick until none are left', () => {
    const { search, mentions, runTicks } = setup(INDEX_CHUNK * 2 + 5, 3);
    expect(runTicks()).toBe(3);
    expect(search.state.dirty).toBe(0);
    expect(mentions.state.dirty).toBe(0);
    for (const [limit] of search.catchUp.mock.calls)
      expect(limit).toBe(INDEX_CHUNK);
  });

  it('starts again when a write marks issues, once while it runs', () => {
    const { mark, search, runTicks } = setup(0, 0);
    runTicks();
    search.state.dirty = 4;
    mark();
    mark();
    expect(runTicks()).toBe(1);
    expect(search.state.dirty).toBe(0);
  });

  it('records a failure and stops until the next mark', () => {
    const { mark, search, errors, runTicks } = setup(1, 0);
    search.catchUp.mockImplementationOnce(() => {
      throw new Error('disk I/O error');
    });
    runTicks();
    expect(errors.record).toHaveBeenCalledWith(
      expect.objectContaining({ source: 'sync', ref: 'indexing' }),
    );
    mark();
    runTicks();
    expect(search.state.dirty).toBe(0);
  });
});
