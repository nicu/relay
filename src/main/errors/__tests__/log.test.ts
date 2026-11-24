// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { testDatabase } from '../../../test/db';
import { createErrorLog, errorRefs } from '../log';

vi.mock('electron', () => {
  throw new Error('the error log needs no Electron');
});

const TOKEN = 'ATATT3xFfGF0abcdefghijklmnop1234567890';

function log() {
  let now = 1_000;
  const errors = createErrorLog(testDatabase(), { now: () => now });
  return { errors, tick: (ms = 1) => (now += ms) };
}

describe('the error log on a real schema', () => {
  it('keeps an error newest first, its secrets taken out', () => {
    const { errors, tick } = log();
    errors.record({ source: 'sync', message: 'first' });
    tick();
    errors.record({
      source: 'outbox',
      key: 'NW-1',
      message: `Jira refused it, token=${TOKEN}`,
      details: { opId: 3, payload: `{"auth":"Bearer ${TOKEN}"}` },
    });
    const { entries, more } = errors.repository.list({});
    expect(entries.map((e) => e.message)).toEqual([
      'Jira refused it, token=[redacted]',
      'first',
    ]);
    expect(more).toBe(false);
    expect(JSON.stringify(entries)).not.toContain(TOKEN);
  });

  it('counts the same failure again instead of adding a row', () => {
    const { errors, tick } = log();
    const ref = errorRefs.sync('inbox');
    const id = errors.record({ source: 'sync', message: 'down', ref });
    tick(5);
    expect(errors.record({ source: 'sync', message: 'down', ref })).toBe(id);
    expect(errors.repository.get(id!)).toMatchObject({
      count: 2,
      lastAt: 1_005,
    });
    // Said differently: a new row.
    expect(errors.record({ source: 'sync', message: 'other', ref })).not.toBe(
      id,
    );
  });

  it('resolves what was about a ref, and a later failure starts anew', () => {
    const { errors } = log();
    const ref = errorRefs.outbox(12);
    const id = errors.record({ source: 'outbox', message: 'no', ref })!;
    errors.resolve(ref, 'succeeded');
    expect(errors.repository.get(id)).toMatchObject({
      resolution: 'succeeded',
      resolvedAt: 1_000,
    });
    expect(errors.record({ source: 'outbox', message: 'no', ref })).not.toBe(
      id,
    );
  });

  it('resolves on the next success only what this run recorded', () => {
    const { errors } = log();
    const ref = errorRefs.query('issueList');
    const id = errors.record({ source: 'data', message: 'broke', ref })!;
    errors.recovered(errorRefs.query('people'));
    expect(errors.repository.get(id)?.resolution).toBeNull();
    errors.recovered(ref);
    expect(errors.repository.get(id)?.resolution).toBe('succeeded');
    // Known resolved: nothing more is asked of the table.
    const resolve = vi.spyOn(errors.repository, 'resolve');
    errors.recovered(ref);
    expect(resolve).not.toHaveBeenCalled();
  });

  it('filters by source, issue and time, a page at a time', () => {
    const { errors, tick } = log();
    for (let i = 0; i < 5; i++) {
      errors.record({
        source: i % 2 ? 'plugin' : 'outbox',
        key: `NW-${i}`,
        message: `e${i}`,
      });
      tick(10);
    }
    expect(errors.repository.list({ source: 'plugin' }).entries).toHaveLength(
      2,
    );
    expect(errors.repository.list({ key: 'NW-4' }).entries[0].message).toBe(
      'e4',
    );
    expect(errors.repository.list({ since: 1_030 }).entries).toHaveLength(2);
    const first = errors.repository.list({ limit: 2 });
    expect(first.more).toBe(true);
    const next = errors.repository.list({
      limit: 2,
      before: first.entries[1].id,
    });
    expect(next.entries.map((e) => e.message)).toEqual(['e2', 'e1']);
  });

  it('counts unseen, marks them seen, follows a renamed issue, prunes and clears', () => {
    const { errors, tick } = log();
    const changed = vi.fn();
    errors.onChange(changed);
    errors.record({ source: 'outbox', key: 'NW-new-1', message: 'a' });
    tick(100);
    errors.record({ source: 'mcp', message: 'b' });
    expect(changed).toHaveBeenCalledTimes(2);
    expect(errors.repository.unseen()).toBe(2);
    errors.repository.markSeen();
    expect(errors.repository.unseen()).toBe(0);
    errors.repository.renameKey('NW-new-1', 'NW-9');
    expect(errors.repository.list({ key: 'NW-9' }).entries).toHaveLength(1);
    expect(errors.repository.prune(1_050)).toBe(1);
    errors.repository.clear();
    expect(errors.repository.count()).toBe(0);
  });

  it('removes only the errors asked for', () => {
    const { errors } = log();
    errors.record({ source: 'sync', message: 'a' });
    errors.record({ source: 'mcp', message: 'b' });
    errors.record({ source: 'plugin', message: 'c' });
    const [c, b] = errors.repository.list({}).entries;
    expect(errors.repository.remove([c.id, b.id, 999])).toBe(2);
    expect(errors.repository.list({}).entries.map((e) => e.message)).toEqual([
      'a',
    ]);
  });

  it('drops what late work records once its account has closed, quietly', () => {
    const db = testDatabase();
    let closed = false;
    const errors = createErrorLog(db, { closed: () => closed });
    errors.record({ source: 'sync', message: 'while open' });
    closed = true;
    db.close();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    expect(
      errors.record({ source: 'sync', message: 'after the switch' }),
    ).toBeNull();
    errors.resolve(errorRefs.sync('inbox'), 'succeeded');
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });
});
