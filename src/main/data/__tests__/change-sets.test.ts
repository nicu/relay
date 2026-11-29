// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { onWritten } from '../../db/tables';
import { describe, expect, it } from 'vitest';
import { data, READER, toolHarness } from '../../mcp/__tests__/harness';
import { createChangeSetRepository } from '../../db/change-sets';
import { createChangeSetMutations } from '../change-set-mutations';
import { createChangeSets } from '../change-sets';
import { createChangeSetQueries } from '../change-set-queries';
import { createWrite, type Mutations } from '../mutations';
import type { UndoPlan } from '../undo';

// Proposing, applying (one undo step, through the outbox) and dismissing
// change sets, on a real database with the app's mutations.

const SOURCE =
  'Standup: NW-1 needs a note that the API moved. Also the export button crashes on an empty list.';

function setup(
  commands: Record<string, unknown> = {},
  captureCalls?: Parameters<typeof createChangeSets>[0]['captureCalls'],
) {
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
  let draft = 0;
  const changeSets = createChangeSets({
    repo,
    write,
    queries: harness.queries,
    commands: {
      run: (async (id: string) => {
        if (id === 'issues.newDraftKey') return `D-${++draft}`;
        return commands[id];
      }) as never,
    },
    projects: () => ['NW'],
    ...(captureCalls ? { captureCalls } : {}),
  });
  harness.addIssue('NW-1');
  harness.addIssue('NW-2');
  return { ...harness, repo, changeSets, steps, changed };
}

const comment = {
  kind: 'comment',
  issueKey: 'NW-1',
  body: 'The API moved.',
  quote: 'NW-1 needs a note that the API moved',
};

describe('proposing', () => {
  it('keeps what its source may touch, waiting for review', () => {
    const t = setup();
    const result = t.changeSets.propose({
      source: { kind: 'skill', label: 'Extract tickets', issueKey: 'NW-2' },
      sourceText: SOURCE,
      ops: [
        comment,
        // Stored, but its text never names it: out of scope.
        { kind: 'comment', issueKey: 'NW-404', body: 'x' },
        {
          kind: 'createIssue',
          projectKey: 'NW',
          type: 'Bug',
          summary: 'Export crashes on an empty list',
          quote: 'the export button crashes on an empty list',
        },
      ],
    });
    expect(result.count).toBe(2);
    expect(result.rejected.map((r) => r.reason)).toEqual([
      'NW-404 isn’t in scope.',
    ]);
    const set = t.repo.get(result.id ?? '');
    expect(set?.ops[0].evidence?.start).toBe(SOURCE.indexOf('NW-1 needs'));
    // Its own table, never Inbox's: its dialog and the title bar read it.
    expect(t.changed.at(-1)).toEqual(['change_sets']);
    const waiting = createChangeSetQueries({ changeSets: t.repo }).changeSets(
      {},
    );
    expect(waiting.data.map((s) => s.id)).toEqual([result.id]);
  });

  it('proposes nothing when nothing survives', () => {
    const t = setup();
    const result = t.changeSets.propose({
      source: { kind: 'mcp', label: 'Claude Code' },
      ops: [{ kind: 'comment', issueKey: 'OPS-1', body: 'x' }],
      scope: 'known',
    });
    expect(result.id).toBeNull();
    expect(t.repo.pending()).toEqual([]);
  });
});

describe('applying', () => {
  it('writes the ticked ops, edited, as one undo step that brings the set back', async () => {
    const t = setup({
      'issues.createOptions': { types: [{ id: '10', name: 'Bug' }] },
    });
    const { id } = t.changeSets.propose({
      source: { kind: 'mcp', label: 'Claude Code' },
      sourceText: SOURCE,
      scope: 'known',
      ops: [
        comment,
        { kind: 'setField', issueKey: 'NW-2', field: 'labels', value: ['api'] },
        {
          kind: 'createIssue',
          projectKey: 'NW',
          type: 'Bug',
          summary: 'Export crashes',
        },
      ],
    });
    const outcome = await t.changeSets.apply(
      {
        id: id ?? '',
        opIds: ['op-1', 'op-3'],
        edits: { 'op-1': 'The API moved to v2.' },
      },
      true,
    );
    expect(outcome.applied).toEqual(['op-1', 'op-3']);
    expect(outcome.created).toEqual({ 'op-3': 'D-1' });
    expect(t.steps).toHaveLength(1);
    expect(t.steps[0].plan.done).toBe('Applied 2 changes from Claude Code');
    const details = t.queries.issueDetails({ key: 'NW-1' }).data;
    expect(JSON.stringify(details)).toContain('The API moved to v2.');
    expect(t.repo.get(id ?? '')?.status).toBe('applied');
    expect(t.repo.get(id ?? '')?.outcome?.applied).toEqual(['op-1', 'op-3']);
    expect(t.queries.issueFields({ key: 'D-1' }).data?.issue.summary).toBe(
      'Export crashes',
    );

    // Undo: the comment goes and the set waits again, its review reopened.
    expect(t.steps[0].plan.afterUndo).toEqual({
      id: 'changes.review',
      params: { id },
    });
    t.steps[0].revert();
    expect(t.repo.get(id ?? '')?.status).toBe('pending');
    // The draft it made goes too.
    expect(t.queries.issueFields({ key: 'D-1' }).data).toBeFalsy();
    expect(
      JSON.stringify(t.queries.issueDetails({ key: 'NW-1' }).data),
    ).not.toContain('The API moved to v2.');
  });

  it('says why an op is refused and keeps the set waiting when nothing was written', async () => {
    const t = setup({ 'issues.createOptions': { types: [] } });
    const { id } = t.changeSets.propose({
      source: { kind: 'mcp', label: 'Claude Code' },
      scope: 'known',
      ops: [
        { kind: 'createIssue', projectKey: 'NW', type: 'Bug', summary: 'x' },
        {
          kind: 'setField',
          issueKey: 'NW-1',
          field: 'duedate',
          value: '2026-12-01',
        },
      ],
    });
    const outcome = await t.changeSets.apply(
      { id: id ?? '', edits: { 'op-2': 'soon' } },
      false,
    );
    expect(outcome.applied).toEqual([]);
    expect(outcome.refused).toEqual([
      { opId: 'op-2', error: 'A due date is a day as YYYY-MM-DD.' },
      { opId: 'op-1', error: 'No issue types known for NW.' },
    ]);
    expect(t.repo.get(id ?? '')?.status).toBe('pending');
  });

  it('can’t apply a set twice', async () => {
    const t = setup();
    const { id } = t.changeSets.propose({
      source: { kind: 'mcp', label: 'Claude Code' },
      scope: 'known',
      ops: [comment],
    });
    await t.changeSets.apply({ id: id ?? '' }, false);
    await expect(t.changeSets.apply({ id: id ?? '' }, false)).rejects.toThrow(
      'These changes were already applied.',
    );
  });
});

describe('dismissing', () => {
  it('is undoable', () => {
    const t = setup();
    const { id } = t.changeSets.propose({
      source: { kind: 'mcp', label: 'Claude Code' },
      scope: 'known',
      ops: [comment],
    });
    t.changeSets.dismiss(id ?? '', true);
    expect(t.repo.get(id ?? '')?.status).toBe('dismissed');
    expect(t.repo.pending()).toEqual([]);
    expect(t.steps[0].plan.afterUndo).toEqual({
      id: 'changes.review',
      params: { id },
    });
    t.steps[0].revert();
    expect(t.repo.get(id ?? '')?.status).toBe('pending');
  });
});

describe('propose_changes', () => {
  it('lands a change set for review instead of writing', async () => {
    const harness = toolHarness({
      commands: {
        'changes.propose': { id: 'changes-1', count: 1, ops: [], rejected: [] },
      },
    });
    const result = data(
      await harness.call('propose_changes', {
        ops: [{ kind: 'comment', issueKey: 'NW-1', body: 'Hi' }],
        sourceText: 'hello',
      }),
    );
    expect(result).toMatchObject({ status: 'pending', id: 'changes-1' });
    expect(harness.ran.at(-1)).toMatchObject({
      id: 'changes.propose',
      params: { scope: 'known', sourceText: 'hello' },
    });
  });

  it('is a draft: a read client proposes too, as the Assistant’s propose_rule', async () => {
    const harness = toolHarness();
    const result = await harness.call(
      'propose_changes',
      { ops: [{ kind: 'comment', issueKey: 'NW-1', body: 'Hi' }] },
      READER,
    );
    // Nothing is refused for being read-only: the set waits in Relay's
    // review and never writes.
    expect(result.ok ? '' : result.error).not.toMatch(/may only read/);
  });
});

describe('a capture in a change set', () => {
  const file = (name: string) => ({
    mutation: 'issueAttachmentAdd' as const,
    params: {
      key: 'NW-1',
      id: `local:${randomUUID()}`,
      name,
      type: 'application/json',
      data: new Uint8Array([1]),
    },
  });

  it('attaches every file of it, as one op applied', async () => {
    const t = setup({}, () => [file('network.har'), file('console.json')]);
    const { id } = t.changeSets.propose({
      source: { kind: 'skill', label: 'Reproduce', issueKey: 'NW-1' },
      scope: 'known',
      ops: [{ kind: 'attachCapture', issueKey: 'NW-1', captureId: 'c-1' }],
    });
    const outcome = await t.changeSets.apply({ id: id ?? '' }, false);
    expect(outcome.applied).toEqual(['op-1']);
    const attachments = t.queries.issueDetails({ key: 'NW-1' }).data
      ?.attachments as { filename: string }[];
    expect(attachments.map((one) => one.filename)).toEqual(
      expect.arrayContaining(['network.har', 'console.json']),
    );
  });

  it('is refused where captures can’t be attached', async () => {
    const t = setup();
    const { id } = t.changeSets.propose({
      source: { kind: 'mcp', label: 'Claude Code' },
      scope: 'known',
      ops: [{ kind: 'attachCapture', issueKey: 'NW-1', captureId: 'c-1' }],
    });
    const outcome = await t.changeSets.apply({ id: id ?? '' }, false);
    expect(outcome.refused).toEqual([
      { opId: 'op-1', error: 'Captures can’t be attached here.' },
    ]);
  });
});
