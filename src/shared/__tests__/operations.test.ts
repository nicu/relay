// Operations defined once (src/shared/operations.ts): what a door is given
// is parsed by the operation's schema before its handler sees it.

import { describe, expect, it } from 'vitest';
import { COMMANDS, isCommandId, paramsOfCommand } from '../commands';
import { MUTATION_TOPICS, paramsOfMutation } from '../data/mutations';
import { topics } from '../data/topics';
import { TIMER_COMMANDS, TIMER_MUTATIONS } from '../features/timers/operations';

describe('a defined command', () => {
  it('is in the catalog as its feature defines it', () => {
    for (const [id, definition] of Object.entries(TIMER_COMMANDS))
      expect(COMMANDS[id as keyof typeof TIMER_COMMANDS]).toBe(definition);
  });

  it('takes what its schema says, and refuses anything else, naming what was wrong', () => {
    expect(
      paramsOfCommand('timers.start', { key: 'NW-1', startedAt: 5 }),
    ).toEqual({ key: 'NW-1', startedAt: 5 });
    expect(() => paramsOfCommand('timers.start', { key: 7 })).toThrow(
      /^timers\.start: .*key/s,
    );
    expect(() => paramsOfCommand('timers.start', undefined)).toThrow(
      /^timers\.start:/,
    );
    expect(() => paramsOfCommand('timers.stopAll', { all: true })).toThrow(
      /^timers\.stopAll:/,
    );
    expect(paramsOfCommand('timers.addTime', undefined)).toBeUndefined();
  });

  it('ignores what its handler ignored: an origin it doesn’t know', () => {
    expect(
      paramsOfCommand('timers.start', {
        key: 'NW-1',
        from: 'somewhere new',
        source: 'agent',
      }),
    ).toEqual({ key: 'NW-1', from: undefined, source: 'agent' });
  });
});

describe('a defined mutation', () => {
  it('touches what its definition says', () => {
    expect(MUTATION_TOPICS.timerHide).toEqual(
      TIMER_MUTATIONS.timerHide.touches,
    );
    expect(MUTATION_TOPICS.timerStart).toEqual([
      topics.timers(),
      topics.drafts(),
    ]);
  });

  it('refuses params its schema doesn’t take', () => {
    expect(paramsOfMutation('timerStop', { ids: ['t1'] })).toEqual({
      ids: ['t1'],
    });
    expect(() => paramsOfMutation('timerStop', { ids: 't1' })).toThrow(
      /^timerStop: .*ids/s,
    );
  });

  it('one not yet moved is taken as it is', () => {
    const params = { ids: ['a'], anything: 1 };
    expect(paramsOfMutation('inboxClear', params)).toBe(params);
  });
});

describe('the palette', () => {
  it('names a command by id wherever it points at one', () => {
    for (const spec of Object.values(COMMANDS)) {
      const keysOf = spec.palette?.keysOf;
      if (keysOf) expect(isCommandId(keysOf), keysOf).toBe(true);
    }
  });
});
