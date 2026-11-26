import { describe, expect, it } from 'vitest';
import { createRunMade, MANY_TARGETS, shouldAsk } from '../asking';

describe('shouldAsk', () => {
  it('asks nothing with Ask before changes off', () => {
    expect(shouldAsk({ effect: 'jira', targets: 50 }, false)).toBe(false);
  });

  it('asks for what exists in Jira, the setup and outside actions; not for drafts or Relay’s own state', () => {
    expect(shouldAsk({ effect: 'jira' }, true)).toBe(true);
    expect(shouldAsk({ effect: 'setup' }, true)).toBe(true);
    expect(shouldAsk({ effect: 'external' }, true)).toBe(true);
    expect(shouldAsk({ effect: 'draft' }, true)).toBe(false);
    expect(shouldAsk({ effect: 'local' }, true)).toBe(false);
  });

  it('asks for many targets at once, whatever the change', () => {
    expect(shouldAsk({ effect: 'local', targets: MANY_TARGETS }, true)).toBe(
      false,
    );
    expect(
      shouldAsk({ effect: 'local', targets: MANY_TARGETS + 1 }, true),
    ).toBe(true);
  });

  it('lets a run change what it made and Jira hasn’t got, unless it’s many', () => {
    expect(shouldAsk({ effect: 'jira', ownedByRun: true }, true)).toBe(false);
    expect(
      shouldAsk({ effect: 'jira', ownedByRun: true, targets: 10 }, true),
    ).toBe(true);
  });
});

describe('createRunMade', () => {
  it('keeps what each run made, approved requests too, apart from other runs', () => {
    const made = createRunMade();
    made.add('a', 'comment:1');
    made.expect('request-1', 'a', () => 'worklog:2');
    made.approved('request-1');
    made.approved('request-unknown');
    expect(made.has('a', 'comment:1')).toBe(true);
    expect(made.has('a', 'worklog:2')).toBe(true);
    expect(made.has('b', 'comment:1')).toBe(false);
  });
});
