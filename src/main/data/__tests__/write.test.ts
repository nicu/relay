// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { createWrite, type Mutations } from '../mutations';
import type { UndoPlan } from '../undo';

// A write and what goes with it, as one undo step.

function setup() {
  const log: string[] = [];
  const steps: { plan: UndoPlan; revert: () => void }[] = [];
  const mutations = {
    issueCommentAdd: {
      run: () => void log.push('write'),
      undoable: () => ({
        label: 'Comment',
        done: 'Commented',
        capture: () => () => void log.push('unwrite'),
        apply: () => void log.push('write'),
      }),
    },
  } as unknown as Mutations;
  const changed: string[][] = [];
  const write = createWrite(
    mutations,
    (plan) => {
      const revert = plan.capture();
      plan.apply();
      steps.push({ plan, revert });
    },
    (topics) => void changed.push(topics),
  );
  const also = {
    apply: () => void log.push('resolve'),
    revert: () => void log.push('reopen'),
    topics: ['inbox' as const],
  };
  return { log, steps, changed, write, also };
}

describe('a write with something going with it', () => {
  it('goes in one undo step, and comes back with it', () => {
    const t = setup();
    t.write(
      'issueCommentAdd',
      { key: 'NW-1', body: 'Hi' },
      { record: true, also: t.also },
    );
    expect(t.log).toEqual(['write', 'resolve']);
    expect(t.steps).toHaveLength(1);
    t.steps[0].revert();
    expect(t.log).toEqual(['write', 'resolve', 'unwrite', 'reopen']);
  });

  it('runs it after the write when nothing is recorded', () => {
    const t = setup();
    t.write(
      'issueCommentAdd',
      { key: 'NW-1', body: 'Hi' },
      { record: false, also: t.also },
    );
    expect(t.log).toEqual(['write', 'resolve']);
    expect(t.steps).toEqual([]);
  });

  it('announces its topics with the write’s', () => {
    const t = setup();
    t.write(
      'issueCommentAdd',
      { key: 'NW-1', body: 'Hi' },
      { record: false, also: t.also },
    );
    expect(t.changed.at(-1)).toEqual(['issue:NW-1', 'inbox']);
  });
});
