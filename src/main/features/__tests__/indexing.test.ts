// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import type { Topic } from '../../../shared/data/topics';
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
  const listeners: ((topics: Topic[]) => void)[] = [];
  const announced: Topic[][] = [];
  const sync = {
    onChanged: (listener: (topics: Topic[]) => void) => {
      listeners.push(listener);
      return () => undefined;
    },
    changed: (topics: Topic[]) => {
      announced.push(topics);
      for (const listener of listeners) listener(topics);
    },
  };
  const search = index(searchDirty);
  const mentions = index(mentionsDirty);
  const errors = { record: vi.fn(() => null) };
  registerIndexing({
    sync,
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
  return { sync, search, mentions, errors, announced, runTicks };
}

describe('the indexing job', () => {
  it('catches up a chunk per tick, then announces search once', () => {
    const { search, mentions, announced, runTicks } = setup(
      INDEX_CHUNK * 2 + 5,
      3,
    );
    expect(runTicks()).toBe(3);
    expect(search.state.dirty).toBe(0);
    expect(mentions.state.dirty).toBe(0);
    for (const [limit] of search.catchUp.mock.calls)
      expect(limit).toBe(INDEX_CHUNK);
    expect(announced).toEqual([['search']]);
  });

  it('starts again on a change, and says nothing when nothing was dirty', () => {
    const { sync, search, announced, runTicks } = setup(0, 0);
    runTicks();
    expect(announced).toEqual([]);
    search.state.dirty = 4;
    sync.changed(['issue:NW-1' as Topic]);
    runTicks();
    expect(search.state.dirty).toBe(0);
    expect(announced).toEqual([['issue:NW-1'], ['search']]);
  });

  it('records a failure and stops until the next change', () => {
    const { sync, search, errors, runTicks } = setup(1, 0);
    search.catchUp.mockImplementationOnce(() => {
      throw new Error('disk I/O error');
    });
    runTicks();
    expect(errors.record).toHaveBeenCalledWith(
      expect.objectContaining({ source: 'sync', ref: 'indexing' }),
    );
    sync.changed(['issue:NW-1' as Topic]);
    runTicks();
    expect(search.state.dirty).toBe(0);
  });
});
