// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { SourceItem } from '../../../shared/knowledge/types';
import { testDatabase } from '../../../test/db';
import { createKnowledgeRepository } from '../../db/knowledge';
import { createReleaseNotesRepository } from '../../db/release-notes';
import { createWrite, type Mutations } from '../mutations';
import { createReleaseMutations } from '../release-mutations';
import { createReleaseQueries } from '../release-queries';
import type { UndoPlan } from '../undo';

// Release readiness on a real schema: the knowledge log's versions, commits
// and refs read into readiness, and the notes edited here as undo steps.

const NOW = Date.parse('2026-11-14T12:00:00Z');
const DAY = 86_400_000;
const SHA = (n: number) => String(n).padEnd(40, '0');

const ITEMS: SourceItem[] = [
  {
    id: 'jira:version/NW/4.2.0',
    source: 'jira',
    kind: 'jira.version',
    occurredAt: NOW,
    author: null,
    content: {
      project: 'NW',
      name: '4.2.0',
      releaseDate: '2026-11-24',
      released: false,
    },
  },
  {
    id: 'jira:version/NW/4.3.0',
    source: 'jira',
    kind: 'jira.version',
    occurredAt: NOW,
    author: null,
    content: {
      project: 'NW',
      name: '4.3.0',
      releaseDate: '2026-12-24',
      released: false,
    },
  },
  {
    id: 'git:northwind@100000000000',
    source: 'git',
    kind: 'git.commit',
    occurredAt: NOW - 4 * DAY,
    author: null,
    content: {
      repo: 'northwind',
      sha: SHA(1),
      parents: [],
      subject: 'NW-210 Retry carrier webhooks',
      body: '',
      mainline: true,
      firstTag: null,
      files: [],
    },
  },
  {
    id: 'git:northwind#refs',
    source: 'git',
    kind: 'git.refs',
    occurredAt: NOW,
    author: null,
    content: {
      repo: 'northwind',
      base: 'main',
      branches: [
        {
          name: 'nw-199-stock-lock',
          remote: false,
          sha: SHA(2),
          at: NOW - 2 * DAY,
          merged: false,
          gone: false,
          commits: [
            {
              sha: SHA(2),
              subject: 'NW-199 Release the lock',
              at: NOW - 2 * DAY,
              author: null,
            },
          ],
        },
      ],
      candidates: [
        {
          name: 'v4.2.0-rc1',
          release: '4.2.0',
          sha: SHA(1),
          at: NOW - 3 * DAY,
          commits: [SHA(1)],
        },
      ],
    },
  },
];

const status = (category: 'new' | 'indeterminate' | 'done') => ({
  id: category,
  name: { new: 'To Do', indeterminate: 'In Progress', done: 'Done' }[category],
  category,
});

const ISSUES = [
  {
    key: 'NW-118',
    summary: 'Price list error states',
    status: status('indeterminate'),
    fixVersions: ['4.2'],
  },
  {
    key: 'NW-199',
    summary: 'Stock lock released',
    status: status('done'),
    fixVersions: ['4.2'],
  },
  {
    key: 'NW-210',
    summary: 'Carrier webhook retries',
    status: status('indeterminate'),
    fixVersions: ['4.3'],
  },
];

function setup() {
  const db = testDatabase();
  const log = createKnowledgeRepository(db);
  log.appendItems(ITEMS, NOW);
  const notes = createReleaseNotesRepository(db);
  const queries = createReleaseQueries({
    projectPage: () => ({ data: { issues: ISSUES } as never, syncedAt: NOW }),
    issues: { byKeys: () => new Map() },
    log,
    notes,
    now: () => NOW,
  });
  const steps: { plan: UndoPlan; revert: () => void }[] = [];
  const write = createWrite(
    createReleaseMutations({ notes, now: () => NOW }) as unknown as Mutations,
    (plan) => {
      const revert = plan.capture();
      plan.apply();
      steps.push({ plan, revert });
    },
    () => undefined,
  );
  const read = () =>
    queries.releaseReadiness({ project: 'NW', release: '4.2' }).data;
  return { read, write, steps };
}

describe('the release readiness query', () => {
  it('reads the release against its candidate tag and branches', () => {
    const { readiness } = setup().read();
    expect(readiness.tags).toEqual([{ repo: 'northwind', name: 'v4.2.0-rc1' }]);
    expect(readiness.date).toBe('2026-11-24');
    expect(readiness.next).toBe('4.3.0');
    expect(readiness.open.map((row) => row.key)).toEqual(['NW-118']);
    expect(
      readiness.notInTag.map((row) => [row.key, row.branch?.name]),
    ).toEqual([['NW-199', 'nw-199-stock-lock']]);
    expect(readiness.notInRelease.map((row) => row.key)).toEqual(['NW-210']);
  });

  it('answers nothing for no release', () => {
    const { queries } = (() => {
      const db = testDatabase();
      return {
        queries: createReleaseQueries({
          projectPage: () => {
            throw new Error('not read');
          },
          issues: { byKeys: () => new Map() },
          log: createKnowledgeRepository(db),
          notes: createReleaseNotesRepository(db),
        }),
      };
    })();
    expect(
      queries.releaseReadiness({ project: 'NW', release: '' }).data.notes,
    ).toEqual([]);
  });
});

describe('release notes', () => {
  it('keeps a line’s own words as an undo step, and puts the summary back on undo', () => {
    const { read, write, steps } = setup();
    write(
      'releaseNoteEdit',
      {
        project: 'NW',
        release: '4.2',
        key: 'NW-118',
        text: '  Import errors   show by the row ',
      },
      { record: true },
    );
    const line = () =>
      read()
        .notes.flatMap((group) => group.lines)
        .find((one) => one.key === 'NW-118');
    expect(line()).toMatchObject({
      text: 'Import errors show by the row',
      edited: true,
    });
    expect(steps[0].plan.done).toBe("Edited NW-118's line in 4.2's notes");
    steps[0].revert();
    expect(line()).toMatchObject({
      text: 'Price list error states',
      edited: false,
    });
  });
});
