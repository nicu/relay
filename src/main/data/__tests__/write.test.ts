// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { createWrite, type Mutations } from '../mutations';
import type { UndoPlan } from '../undo';
import { fakeErrors } from '../../../test/errors';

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

describe('several writes made together', () => {
  function several() {
    const log: string[] = [];
    const steps: { plan: UndoPlan; revert: () => void }[] = [];
    const plan = (key: string): UndoPlan => ({
      label: `Assign ${key}`,
      done: `Assigned ${key}`,
      capture: () => () => void log.push(`unassign ${key}`),
      apply: () => void log.push(`assign ${key}`),
    });
    const mutations = {
      issueAssign: {
        run: ({ key }: { key: string }) => void log.push(`assign ${key}`),
        undoable: ({ key }: { key: string }) => {
          if (key === 'NW-3') throw new Error('NW-3 isn’t stored.');
          return key === 'NW-4' ? null : plan(key);
        },
      },
    } as unknown as Mutations;
    const changed: string[][] = [];
    const write = createWrite(
      mutations,
      (step) => {
        const revert = step.capture();
        step.apply();
        steps.push({ plan: step, revert });
      },
      (topics) => void changed.push(topics),
    );
    const calls = ['NW-1', 'NW-2', 'NW-3', 'NW-4'].map((key) => ({
      mutation: 'issueAssign' as const,
      params: { key, accountId: 'ana' },
    }));
    const step = (count: number) => ({
      label: `Assign ${count} issues`,
      done: `Assigned ${count} issues`,
    });
    return { log, steps, changed, write, calls, step };
  }

  it('is one undo step, and one undo puts every one back', () => {
    const t = several();
    const results = t.write.all(t.calls, { record: true, step: t.step });

    expect(results).toEqual([
      'written',
      'written',
      { error: 'NW-3 isn’t stored.' },
      'unchanged',
    ]);
    expect(t.steps).toHaveLength(1);
    expect(t.steps[0].plan.done).toBe('Assigned 2 issues');
    expect(t.log).toEqual(['assign NW-1', 'assign NW-2']);
    t.steps[0].revert();
    expect(t.log.slice(2)).toEqual(['unassign NW-2', 'unassign NW-1']);
    expect(t.changed).toEqual([['issue:NW-1', 'issue:NW-2']]);
  });

  it('just writes each when nothing is recorded', () => {
    const t = several();
    t.write.all(t.calls, { record: false, step: t.step });
    expect(t.steps).toEqual([]);
    expect(t.log).toEqual([
      'assign NW-1',
      'assign NW-2',
      'assign NW-3',
      'assign NW-4',
    ]);
  });
});

describe('a write that fails', () => {
  function failing() {
    let broken = true;
    const mutations = {
      issueAssign: {
        run: () => {
          if (broken) throw new Error('Not stored.');
        },
      },
    } as unknown as Mutations;
    const errors = fakeErrors();
    const write = createWrite(
      mutations,
      () => undefined,
      () => undefined,
      errors,
    );
    return { write, errors, mend: () => void (broken = false) };
  }
  const params = { key: 'NW-1', accountId: 'ana' };

  it('is recorded once, whoever made it, and the next that works resolves it', () => {
    const t = failing();
    expect(() =>
      t.write('issueAssign', params, { record: false }),
    ).toThrowError('Not stored.');
    expect(t.errors.recorded).toEqual([
      {
        source: 'data',
        command: 'issueAssign',
        message: 'Not stored.',
        ref: 'mutation:issueAssign',
      },
    ]);
    t.mend();
    t.write('issueAssign', params, { record: false });
    expect(t.errors.resolved).toEqual(['mutation:issueAssign']);
  });

  it('of several is recorded as it’s answered', () => {
    const t = failing();
    const results = t.write.all([{ mutation: 'issueAssign', params }], {
      record: false,
      step: () => ({ label: '', done: '' }),
    });
    expect(results).toEqual([{ error: 'Not stored.' }]);
    expect(t.errors.recorded.map((e) => e.ref)).toEqual([
      'mutation:issueAssign',
    ]);
  });
});
