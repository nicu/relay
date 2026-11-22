// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { testDatabase } from '../../../test/db';
import { createReleaseNotesRepository } from '../../db/release-notes';
import { createWrite, type Mutations } from '../mutations';
import { createReleaseMutations } from '../release-mutations';
import { createReleaseQueries } from '../release-queries';
import type { UndoPlan } from '../undo';

// Release readiness on a real schema: the project's issues and Jira's open
// versions read into readiness, and the notes edited here as undo steps.

const NOW = Date.parse('2026-11-14T12:00:00Z');

/** NW's open versions as `jira.versions` keeps them. */
const VERSIONS = [
  { name: '4.2.0', releaseDate: '2026-11-24' },
  { name: '4.3.0', releaseDate: '2026-12-24' },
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

/** PAY's open versions: the same release, spelled its own way. */
const PAY_VERSIONS = [{ name: 'v4.2.0', releaseDate: '2026-11-27' }];

/** The `release:#4.2` list: NW's issues in it and PAY's. */
const RELEASE_ISSUES = [
  ...ISSUES.slice(0, 2),
  {
    key: 'PAY-7',
    summary: 'Refund webhook',
    status: status('new'),
    fixVersions: ['v4.2.0'],
  },
];

function setup() {
  const db = testDatabase();
  const notes = createReleaseNotesRepository(db);
  const queries = createReleaseQueries({
    projectPage: () => ({ data: { issues: ISSUES } as never, syncedAt: NOW }),
    issueList: () => ({ data: RELEASE_ISSUES as never, syncedAt: NOW }),
    notes,
    allVersions: () => ({ NW: VERSIONS, PAY: PAY_VERSIONS }),
    releasedVersions: () => ({}),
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
  return { read, write, steps, queries };
}

describe('the releases query', () => {
  it('says which its line left behind, knowing what shipped', () => {
    const queries = createReleaseQueries({
      projectPage: () => {
        throw new Error('not read');
      },
      issueList: () => {
        throw new Error('not read');
      },
      notes: createReleaseNotesRepository(testDatabase()),
      allVersions: () => ({
        NW: [
          { name: 'BE - 2.9.2', versionId: '1' },
          { name: 'BE - 3.9.0', versionId: '2' },
        ],
      }),
      releasedVersions: () => ({
        NW: [{ name: 'BE - 3.8.3', versionId: '3' }],
      }),
    });
    expect(
      queries.releases({}).data.map((one) => [one.name, !!one.leftBehind]),
    ).toEqual([
      ['BE - 2.9.2', true],
      ['BE - 3.9.0', false],
    ]);
  });
});

describe('the release readiness query', () => {
  it('reads the release’s date, what is still open, and the next release', () => {
    const { readiness } = setup().read();
    expect(readiness.date).toBe('2026-11-24');
    expect(readiness.next).toBe('4.3.0');
    expect(readiness.open.map((row) => row.key)).toEqual(['NW-118']);
    expect(readiness).toMatchObject({ done: 1, total: 2 });
  });

  it('answers nothing for no release', () => {
    const { queries } = (() => {
      const db = testDatabase();
      return {
        queries: createReleaseQueries({
          projectPage: () => {
            throw new Error('not read');
          },
          issueList: () => {
            throw new Error('not read');
          },
          notes: createReleaseNotesRepository(db),
          allVersions: () => ({}),
          releasedVersions: () => ({}),
        }),
      };
    })();
    expect(
      queries.releaseReadiness({ project: 'NW', release: '' }).data.notes,
    ).toEqual([]);
  });
});

describe('the release page query', () => {
  it('reads one release across its projects, each with its own date', () => {
    const page = setup().queries.releasePage({ release: 'v4.2' }).data;
    expect(page.key).toBe('#4.2');
    expect(page.name).toBe('4.2');
    expect(page.projects.map((p) => [p.project, p.release, p.date])).toEqual([
      ['NW', '4.2', '2026-11-24'],
      ['PAY', 'v4.2.0', '2026-11-27'],
    ]);
    expect(page).toMatchObject({
      open: 2,
      done: 1,
      total: 3,
      first: '2026-11-24',
      last: '2026-11-27',
    });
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
