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

function setup() {
  const db = testDatabase();
  const notes = createReleaseNotesRepository(db);
  const queries = createReleaseQueries({
    projectPage: () => ({ data: { issues: ISSUES } as never, syncedAt: NOW }),
    notes,
    openVersions: (project) => (project === 'NW' ? VERSIONS : []),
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
          notes: createReleaseNotesRepository(db),
          openVersions: () => [],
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
