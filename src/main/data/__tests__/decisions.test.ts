// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { onWritten } from '../../db/tables';
import { NOW, toolHarness } from '../../mcp/__tests__/harness';
import { createChangeSetRepository } from '../../db/change-sets';
import { registerDecisions } from '../../features/decisions';
import { createChangeSetMutations } from '../change-set-mutations';
import { createChangeSets } from '../change-sets';
import { createWrite, type Mutations } from '../mutations';
import type { UndoPlan } from '../undo';

vi.mock('electron', () => {
  throw new Error('Decisions need no Electron.');
});

// An epic's decision record (docs/plans/decision-record.md) on a real
// database with the app's mutations: recorded by hand (`decisions.*`
// commands, an undo step each from a window) and from a change set.

const COMMENT =
  'After the call we agreed: suppliers upload price lists as CSV only.';

type Handler = (params: unknown, origin: { window: unknown }) => unknown;

function setup() {
  const harness = toolHarness();
  const repo = createChangeSetRepository(harness.db);
  const mutations = { ...harness.mutations } as Mutations;
  Object.assign(
    mutations,
    createChangeSetMutations({ changeSets: repo, mutations: () => mutations }),
  );
  const steps: { plan: UndoPlan; revert: () => void }[] = [];
  // What each committed write wrote, by table.
  const changed: string[][] = [];
  onWritten(harness.db, null, (tables) => void changed.push(tables));
  const write = createWrite(mutations, (plan) => {
    const revert = plan.capture();
    plan.apply();
    steps.push({ plan, revert });
  });
  const handlers = new Map<string, Handler>();
  registerDecisions(
    {
      commands: {
        handle: (id: string, fn: Handler) => void handlers.set(id, fn),
      },
    } as never,
    { write },
  );
  const command = (id: string, params: unknown, inWindow = true) =>
    handlers.get(id)?.(params, { window: inWindow ? {} : null });
  const changeSets = createChangeSets({
    repo,
    write,
    queries: harness.queries,
    commands: { run: (async () => undefined) as never },
    projects: () => ['NW'],
  });
  harness.addIssue('NW-100', {
    issue_type: 'Epic',
    summary: 'Supplier portal',
  });
  harness.addIssue(
    'NW-12',
    { epic_key: 'NW-100', epic_summary: 'Supplier portal' },
    {
      comments: [
        {
          id: '10',
          issue_key: 'NW-12',
          author_id: 'ana',
          author_name: 'Ana Pop',
          author_avatar: null,
          body_md: COMMENT,
          created_at: NOW - 86_400_000,
          updated_at: NOW - 86_400_000,
        },
      ],
    },
  );
  const record = () => harness.queries.decisions({ epicKey: 'NW-100' }).data;
  return { ...harness, steps, changed, command, changeSets, record, repo };
}

describe('recording by hand', () => {
  it('takes who and when from the comment it came from, as an undo step', () => {
    const t = setup();
    const result = t.command('decisions.add', {
      epicKey: 'nw-100',
      text: '  Suppliers upload CSV only. ',
      source: { kind: 'comment', issueKey: 'NW-12', commentId: '10' },
    }) as { id: string };
    expect(t.record()).toEqual([
      {
        id: result.id,
        epicKey: 'NW-100',
        text: 'Suppliers upload CSV only.',
        decidedAt: NOW - 86_400_000,
        decidedBy: { id: 'ana', name: 'Ana Pop' },
        source: { kind: 'comment', issueKey: 'NW-12', commentId: '10' },
        createdAt: NOW,
      },
    ]);
    expect(t.changed.at(-1)).toEqual(['decisions']);
    expect(t.steps).toHaveLength(1);
    expect(t.steps[0].plan.done).toBe(
      'Recorded “Suppliers upload CSV only.” on NW-100',
    );
    t.steps[0].revert();
    expect(t.record()).toEqual([]);
    // Redo puts back the same row.
    t.steps[0].plan.apply();
    expect(t.record().map((one) => one.id)).toEqual([result.id]);
  });

  it('lists newest first, and edits and removes, each undone', () => {
    const t = setup();
    const older = t.command('decisions.add', {
      epicKey: 'NW-100',
      text: 'Older',
      decidedAt: NOW - 10 * 86_400_000,
    }) as { id: string };
    const newer = t.command('decisions.add', {
      epicKey: 'NW-100',
      text: 'Newer',
      decidedBy: { id: 'sam', name: 'Sam Okafor' },
    }) as { id: string };
    expect(t.record().map((one) => one.text)).toEqual(['Newer', 'Older']);

    t.command('decisions.change', { id: older.id, text: 'Older, reworded' });
    expect(t.record()[1]).toMatchObject({
      text: 'Older, reworded',
      decidedAt: NOW - 10 * 86_400_000,
    });
    t.steps.at(-1)?.revert();
    expect(t.record()[1].text).toBe('Older');

    t.command('decisions.delete', { id: newer.id });
    expect(t.record().map((one) => one.text)).toEqual(['Older']);
    t.steps.at(-1)?.revert();
    expect(t.record()[0]).toMatchObject({
      text: 'Newer',
      decidedBy: { id: 'sam', name: 'Sam Okafor' },
    });
  });

  it('isn’t recorded without a window, and refuses no words', () => {
    const t = setup();
    t.command('decisions.add', { epicKey: 'NW-100', text: 'Headless' }, false);
    expect(t.steps).toEqual([]);
    expect(t.record()).toHaveLength(1);
    expect(() =>
      t.command('decisions.add', { epicKey: 'NW-100', text: '  ' }),
    ).toThrow('A decision needs words.');
  });
});

describe('suggested in a change set', () => {
  it('lands on the issue’s epic, from the comment that holds its quote, as part of the set’s step', async () => {
    const t = setup();
    const proposed = t.changeSets.propose({
      source: { kind: 'skill', label: 'Decisions', issueKey: 'NW-12' },
      sourceText: COMMENT,
      ops: [
        {
          kind: 'addDecision',
          text: 'Suppliers upload price lists as CSV only.',
          // The model names another epic: ignored, its issue's counts.
          epic: 'NW-999',
          quote: 'suppliers upload price lists as CSV only',
        },
      ],
    });
    expect(proposed.rejected.map((r) => r.reason)).toEqual([]);
    expect(proposed.ops[0]).toMatchObject({
      kind: 'addDecision',
      issueKey: 'NW-12',
      epicKey: 'NW-100',
    });
    const outcome = await t.changeSets.apply({ id: proposed.id ?? '' }, true);
    expect(outcome.applied).toEqual(['op-1']);
    expect(t.record()).toEqual([
      expect.objectContaining({
        text: 'Suppliers upload price lists as CSV only.',
        decidedBy: { id: 'ana', name: 'Ana Pop' },
        decidedAt: NOW - 86_400_000,
        source: { kind: 'comment', issueKey: 'NW-12', commentId: '10' },
      }),
    ]);
    // One step: its undo takes the decision back and the set waits again.
    expect(t.steps).toHaveLength(1);
    t.steps[0].revert();
    expect(t.record()).toEqual([]);
    expect(t.repo.get(proposed.id ?? '')?.status).toBe('pending');
  });

  it('is left out for an issue in no epic', () => {
    const t = setup();
    t.addIssue('NW-7');
    const proposed = t.changeSets.propose({
      source: { kind: 'skill', label: 'Decisions', issueKey: 'NW-7' },
      ops: [{ kind: 'addDecision', issue: 'NW-7', text: 'Drop it.' }],
    });
    expect(proposed.id).toBeNull();
    expect(proposed.rejected.map((r) => r.reason)).toEqual([
      'NW-7 is in no epic.',
    ]);
  });
});
