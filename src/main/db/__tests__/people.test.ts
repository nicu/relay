// @vitest-environment node
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { testDatabase } from '../../../test/db';
import { MIGRATIONS, migrate } from '../database';
import { createIssueRepository, type IssueRow } from '../issues';
import { createPeopleRepository } from '../people';

const user = (id: string, name: string) => ({
  accountId: id,
  displayName: name,
  avatarUrls: { '48x48': `https://avatars/${id}.png` },
});

const row = (
  key: string,
  people: { assignee?: unknown; reporter?: unknown },
): IssueRow =>
  ({
    key,
    id: key.replace(/\D/g, ''),
    project_key: 'NW',
    summary: `${key} summary`,
    status_id: '1',
    status_name: 'To Do',
    status_category: 'new',
    issue_type: 'Task',
    updated_at: 1,
    created_at: 1,
    raw: JSON.stringify({ key, fields: people }),
  }) as IssueRow;

const ada = user('ada', 'Ada Lovelace');
const alan = user('alan', 'Alan Turing');
const grace = user('grace', 'Grace Hopper');

const names = (people: ReturnType<typeof createPeopleRepository>) =>
  people
    .all()
    .map((person) => person.name)
    .sort();

describe('people seen on issues', () => {
  it('follows each issue’s assignee and reporter as rows are written', () => {
    const db = testDatabase();
    const issues = createIssueRepository(db);
    const people = createPeopleRepository(db);

    issues.upsertRows([row('NW-1', { assignee: ada, reporter: alan })]);
    expect(names(people)).toEqual(['Ada Lovelace', 'Alan Turing']);
    expect(people.byId('ada')).toEqual({
      id: 'ada',
      name: 'Ada Lovelace',
      avatarUrl: 'https://avatars/ada.png',
    });

    // Upserted again, then refreshed: the new assignee replaces the old.
    issues.upsertRows([row('NW-1', { assignee: grace, reporter: alan })]);
    expect(names(people)).toEqual(['Alan Turing', 'Grace Hopper']);
    issues.refreshRows([row('NW-1', { reporter: alan })]);
    expect(names(people)).toEqual(['Alan Turing']);
    expect(people.search('tur', 5).map((p) => p.id)).toEqual(['alan']);
  });

  it('moves with a renamed issue and goes with a forgotten one', () => {
    const db = testDatabase();
    const issues = createIssueRepository(db);
    const people = createPeopleRepository(db);
    issues.upsertRows([row('NW-1', { assignee: ada })]);

    issues.rename('NW-1', 'NW-2', '2');
    expect(names(people)).toEqual(['Ada Lovelace']);

    issues.forget('NW-2');
    expect(people.all()).toEqual([]);
  });

  it('reads the issues stored before it was kept', () => {
    const db = new DatabaseSync(':memory:');
    const before = MIGRATIONS.filter((m) => m.name !== '0039_issue_people');
    migrate(db, before);
    createIssueRepository(db).upsertRows([
      row('NW-1', { assignee: ada, reporter: grace }),
    ]);

    migrate(db);

    expect(names(createPeopleRepository(db))).toEqual([
      'Ada Lovelace',
      'Grace Hopper',
    ]);
  });
});

describe('an issue whose payload isn’t JSON', () => {
  it('is stored, naming nobody', () => {
    const db = testDatabase();
    const issues = createIssueRepository(db);
    issues.upsertRows([{ ...row('NW-1', {}), raw: 'not json' }]);
    expect(issues.row('NW-1')?.raw).toBe('not json');
    expect(createPeopleRepository(db).all()).toEqual([]);
  });
});
