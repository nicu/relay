// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { testDatabase } from '../../../test/db';
import { MockIssueRow } from '../../../test/rows';
import { createIssueRepository } from '../issues';
import { createWorkedOnRepository, WORKED_ON_VERSION } from '../worked-on';

describe('issues worked on', () => {
  it('keeps a mark by id, so a moved issue keeps it under its new key', () => {
    const db = testDatabase();
    const issues = createIssueRepository(db);
    const workedOn = createWorkedOnRepository(db);
    issues.upsertRows([MockIssueRow({ key: 'PAY-1', id: '10' })]);
    workedOn.mark([{ id: '10', at: 5 }]);
    issues.rename('PAY-1', 'OPS-7', '10');
    expect([...workedOn.keys()]).toEqual(['OPS-7']);
  });

  it('marks of another version are forgotten and asked again', () => {
    const db = testDatabase();
    const workedOn = createWorkedOnRepository(db);
    createIssueRepository(db).upsertRows([
      MockIssueRow({ key: 'PAY-1', id: '10' }),
    ]);
    workedOn.mark([{ id: '10', at: 5 }]);
    workedOn.setCheckedAt(100);
    expect(workedOn.checkedAt()).toBe(100);
    db.prepare('UPDATE issue_worked_on_check SET version = ?').run(
      WORKED_ON_VERSION - 1,
    );
    expect(workedOn.checkedAt()).toBeNull();
    expect(workedOn.keys().size).toBe(0);
  });
});

describe('a list drops what was done before the window', () => {
  it('keeps open ones, recent ones and the ones it’s told to', () => {
    const db = testDatabase();
    const issues = createIssueRepository(db);
    const done = (key: string, updated_at: number) =>
      MockIssueRow({ key, status_category: 'done', updated_at });
    issues.replaceList('involved', [
      done('PAY-1', 10),
      done('PAY-2', 10),
      done('PAY-3', 500),
      MockIssueRow({
        key: 'PAY-4',
        status_category: 'indeterminate',
        updated_at: 10,
      }),
    ]);
    issues.dropDone('involved', 100, ['PAY-2']);
    expect(issues.listKeys(['involved']).sort()).toEqual([
      'PAY-2',
      'PAY-3',
      'PAY-4',
    ]);
  });
});
