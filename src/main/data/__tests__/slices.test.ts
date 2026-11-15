// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { eachInSlices } from '../slices';

describe('eachInSlices', () => {
  it('runs every item in order, letting other work in between slices', async () => {
    let clock = 0;
    const seen: string[] = [];
    // Other work waiting for the loop: a window's read, Jira's answer.
    setImmediate(() => seen.push('other'));
    // Each step takes 5 ms of the clock: two fit in a slice of 8 ms.
    const done = eachInSlices(
      ['a', 'b', 'c', 'd', 'e'],
      (item, index) => {
        seen.push(`${item}${index}`);
        clock += 5;
      },
      { sliceMs: 8, now: () => clock },
    );
    // The first slice ran at once, then gave the loop a turn.
    expect(seen).toEqual(['a0', 'b1']);
    await done;
    expect(seen).toEqual(['a0', 'b1', 'other', 'c2', 'd3', 'e4']);
  });

  it('never waits after the last item', async () => {
    let turns = 0;
    await eachInSlices(['a'], () => turns++, { sliceMs: 0, now: () => 0 });
    expect(turns).toBe(1);
  });
});
