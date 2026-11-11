// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import type { CommandId } from '../../../shared/commands';
import type { MutationName } from '../../../shared/data/mutations';
import type { Topic } from '../../../shared/data/topics';
import type { SourceItem } from '../../../shared/knowledge/types';
import { captureText } from '../../../shared/knowledge/extractors/capture-text';
import { createCaptureMutations } from '../../data/capture-mutations';
import { createCaptureQueries } from '../../data/capture-queries';
import { buildInbox } from '../../data/inbox';
import {
  createMutations,
  createWrite,
  type Mutations,
} from '../../data/mutations';
import type { UndoPlan } from '../../data/undo';
import { createCaptureRepository } from '../../db/captures';
import { createWorld, issueRow } from '../../rules/__tests__/world';
import { registerCaptureCommands } from '../commands';

vi.mock('electron', () => {
  throw new Error('capture commands need no Electron');
});

const EMAIL = `From: Ana Pop <ana@client.example>
Sent: Tuesday, November 4, 2026 10:12 AM
Subject: Invoice totals

Totals are off by a cent on NW-2, key ghp_abcdefghijklmnopqrstuvwxyz0123456789AB.`;

type Handler = (params: unknown, origin: { window: unknown }) => unknown;

const inWindow: { window: unknown } = { window: {} };
const headless = { window: null };

/** The commands on a real schema: captures' real mutations, Jira's faked. */
function setup() {
  const world = createWorld();
  world.issues.upsertRows([
    { ...issueRow('NW-1'), epic_key: 'NW-9', epic_summary: 'Invoices' },
    issueRow('NW-2'),
  ]);
  const captures = createCaptureRepository(world.db);
  const jira: { mutation: MutationName; params: unknown }[] = [];
  const fake = (mutation: MutationName) => ({
    run: (params: unknown) => void jira.push({ mutation, params }),
    undoable: (params: unknown): UndoPlan => ({
      label: mutation,
      done: mutation,
      capture: () => () => {
        jira.splice(
          jira.findIndex((one) => one.params === params),
          1,
        );
      },
      apply: () => void jira.push({ mutation, params }),
    }),
  });
  const mutations = {
    ...createCaptureMutations({
      captures,
      issues: world.issues,
      now: () => 1000,
    }),
    issueCommentAdd: fake('issueCommentAdd'),
    issueCreate: fake('issueCreate'),
  } as unknown as Mutations;
  // The undo stack, as the undo feature runs it.
  const steps: { plan: UndoPlan; revert?: () => void }[] = [];
  const undo = () => steps.pop()?.revert?.();
  const changed: Topic[][] = [];
  const write = createWrite(
    mutations,
    (plan) => {
      const revert = plan.capture();
      plan.apply();
      steps.push({ plan, revert });
    },
    (touched) => changed.push(touched),
  );
  const handlers = new Map<string, Handler>();
  const ran: { id: string; params: unknown }[] = [];
  const appended: SourceItem[] = [];
  let ids = 0;
  registerCaptureCommands({
    commands: {
      handle: ((id: CommandId, handler: Handler) =>
        void handlers.set(id, handler)) as never,
      run: (async (id: CommandId, params: unknown) => {
        ran.push({ id, params });
        if (id === 'issues.createOptions') {
          return {
            projects: ['NW'],
            projectKey: 'NW',
            types: [
              { id: 'e', name: 'Epic' },
              { id: 'b', name: 'Bug' },
              { id: 't', name: 'Task' },
            ],
            epics: [],
          };
        }
        if (id === 'issues.newDraftKey') return 'D-1';
        if (id === 'assistant.runSkill') {
          return { conversationId: 'chat-1', turnId: 'turn-1' };
        }
        return undefined;
      }) as never,
    },
    stores: { get: (() => ['NW']) as never },
    captures,
    knowledge: {
      appendItems: (items) => {
        appended.push(...items);
        return items.length;
      },
    },
    write,
    changed: (touched) => void changed.push(touched),
    errors: { record: () => null },
    newId: () => `cap-${++ids}`,
    now: () => 2000,
  });
  const run = (id: CommandId, params: unknown, origin = inWindow) =>
    handlers.get(id)!(params, origin);
  return {
    world,
    captures,
    jira,
    steps,
    undo,
    ran,
    appended,
    changed,
    run,
    queries: createCaptureQueries({ captures }),
  };
}

describe('capture commands', () => {
  it('keep an email: plain text, its headers, the keys it names; an undo step', async () => {
    const t = setup();
    expect(await t.run('capture.create', { text: EMAIL })).toEqual({
      id: 'cap-1',
    });
    expect(t.captures.get('cap-1')).toMatchObject({
      source: 'email',
      meta: { from: 'Ana Pop <ana@client.example>', subject: 'Invoice totals' },
      keys: ['NW-2'],
      issueKey: null,
      createdAt: 1000,
    });
    expect(t.steps.map((step) => step.plan.done)).toEqual([
      'Captured “Invoice totals”',
    ]);
    t.undo();
    expect(t.captures.get('cap-1')).toBeNull();
  });

  it('read HTML to text, keep none of it, and say null when there are no words', async () => {
    const t = setup();
    await t.run('capture.create', {
      html: '<p>Hello <b>there</b></p><img src="https://pixel.example/x.gif">',
    });
    expect(t.captures.get('cap-1')?.text).toBe('Hello there');
    expect(
      await t.run('capture.create', { text: '  ', html: '<br>' }),
    ).toBeNull();
  });

  it('take an .eml file as an email', async () => {
    const t = setup();
    await t.run('capture.create', {
      eml: 'From: Ana <ana@x.example>\nSubject: Re: NW-1 rounding\n\nStill wrong.',
    });
    expect(t.captures.get('cap-1')).toMatchObject({
      source: 'email',
      text: 'Still wrong.',
      meta: { subject: 'Re: NW-1 rounding' },
      keys: ['NW-1'],
    });
  });

  it('link to an issue with its epic and project, and unlink; each undoes', async () => {
    const t = setup();
    await t.run('capture.create', { text: 'A note' });
    await t.run('capture.link', { id: 'cap-1', key: 'nw-1' });
    expect(t.captures.get('cap-1')).toMatchObject({
      issueKey: 'NW-1',
      epicKey: 'NW-9',
      projectKey: 'NW',
    });
    expect(
      t.queries.captures({ issueKey: 'NW-1' }).data.map((c) => c.id),
    ).toEqual(['cap-1']);
    t.undo();
    expect(t.captures.get('cap-1')?.issueKey).toBeNull();
    expect(() =>
      t.run('capture.link', { id: 'cap-1', key: 'not a key' }),
    ).toThrow(/not an issue key/);
  });

  it('comment quoted with who and when, linking it; undo takes both back', async () => {
    const t = setup();
    await t.run('capture.create', { text: EMAIL });
    expect(
      await t.run('capture.comment', { id: 'cap-1', key: 'NW-2' }),
    ).toEqual({
      key: 'NW-2',
    });
    expect(t.jira).toEqual([
      {
        mutation: 'issueCommentAdd',
        params: {
          key: 'NW-2',
          body: expect.stringMatching(
            /^_From Email · Ana Pop · Tuesday, November 4, 2026 10:12 AM · “Invoice totals”_\n\n> Totals are off/,
          ),
        },
      },
    ]);
    expect(t.captures.get('cap-1')).toMatchObject({
      issueKey: 'NW-2',
      actions: [{ kind: 'comment', key: 'NW-2', at: 2000 }],
    });
    t.undo();
    expect(t.jira).toEqual([]);
    expect(t.captures.get('cap-1')).toMatchObject({
      issueKey: null,
      actions: [],
    });
  });

  it('draft an issue in its project as a Task, the capture quoted', async () => {
    const t = setup();
    await t.run('capture.create', { text: EMAIL });
    expect(await t.run('capture.newDraft', { id: 'cap-1' })).toEqual({
      key: 'D-1',
    });
    expect(t.jira[0]).toEqual({
      mutation: 'issueCreate',
      params: expect.objectContaining({
        key: 'D-1',
        projectKey: 'NW',
        type: { id: 't', name: 'Task' },
        summary: 'Invoice totals',
        assignToMe: false,
        epicKey: null,
      }),
    });
    expect(t.captures.get('cap-1')?.actions).toEqual([
      { kind: 'draft', key: 'D-1', at: 2000 },
    ]);
    await expect(
      t.run('capture.newDraft', { id: 'cap-1', type: 'Story' }),
    ).rejects.toThrow('NW has no type “Story”.');
  });

  it('save to knowledge as a capture item, secrets redacted, scoped to its issue', async () => {
    const t = setup();
    await t.run('capture.create', { text: EMAIL });
    await t.run('capture.link', { id: 'cap-1', key: 'NW-2' });
    expect(await t.run('capture.saveToKnowledge', { id: 'cap-1' })).toEqual({
      itemId: 'capture:cap-1',
    });
    const [item] = t.appended;
    expect(item).toMatchObject({
      id: 'capture:cap-1',
      source: 'capture',
      kind: 'capture',
      author: { kind: 'email', value: 'ana@client.example', name: 'Ana Pop' },
      content: { title: 'Invoice totals', issueKey: 'NW-2' },
    });
    if (item.kind !== 'capture') throw new Error('not a capture');
    expect(item.content.text).not.toContain(
      'ghp_abcdefghijklmnopqrstuvwxyz0123456789AB',
    );
    expect(item.content.text).not.toContain('Subject:');
    expect(t.captures.get('cap-1')?.actions).toEqual([
      { kind: 'knowledge', at: 2000 },
    ]);
    // Indexed in the background.
    await Promise.resolve();
    await Promise.resolve();
    expect(t.ran.map((one) => one.id)).toContain('knowledge.reindex');
    // Search finds it by its words, under its issue.
    const passages = captureText.extract(item).passages ?? [];
    expect(passages.map((p) => [p.locator, p.issueKey])).toEqual([
      ['title', 'NW-2'],
      ['p1', 'NW-2'],
    ]);
  });

  it('give skills its text and context; delete undoes back into Inbox', async () => {
    const t = setup();
    await t.run('capture.create', { text: EMAIL });
    expect(await t.run('capture.context', { id: 'cap-1' })).toMatchObject({
      id: 'cap-1',
      title: 'Invoice totals',
      keys: ['NW-2'],
      prompt: expect.stringContaining('Issues named: NW-2'),
    });
    expect(await t.run('capture.context', { id: 'gone' })).toBeNull();
    await t.run('capture.delete', { ids: ['cap-1'] });
    expect(t.captures.get('cap-1')).toBeNull();
    expect(t.steps.at(-1)?.plan.afterUndo).toEqual({
      id: 'inbox.reveal',
      params: { ids: ['capture:cap-1'] },
    });
    t.undo();
    expect(t.captures.get('cap-1')?.text).toBe(EMAIL);
  });

  it('run a skill on the capture: its context as the text, on the issue it names', async () => {
    const t = setup();
    await t.run('capture.create', { text: EMAIL });
    expect(
      await t.run('capture.runSkill', { id: 'cap-1', skillId: 'decisions' }),
    ).toEqual({ conversationId: 'chat-1', turnId: 'turn-1' });
    const asked = t.ran.find((one) => one.id === 'assistant.runSkill');
    expect(asked?.params).toMatchObject({
      skillId: 'decisions',
      issueKey: 'NW-2',
      text: expect.stringContaining('Totals are off by a cent'),
    });
    expect((asked?.params as { text: string }).text).toContain('From: Ana Pop');
    expect(
      await t.run('capture.runSkill', { id: 'gone', skillId: 'decisions' }),
    ).toBeNull();
  });

  it("aren't recorded without a window (MCP, automation)", async () => {
    const t = setup();
    await t.run('capture.create', { text: 'From a script' }, headless);
    expect(t.steps).toEqual([]);
    expect(t.captures.get('cap-1')).not.toBeNull();
  });
});

describe('captures in Inbox', () => {
  it('are items in the Captured group, a linked one with its issue, until Done', async () => {
    const t = setup();
    await t.run('capture.create', { text: EMAIL });
    await t.run('capture.create', { text: 'Loose note' });
    await t.run('capture.link', { id: 'cap-1', key: 'NW-1' });
    const inputs = () => ({
      ...t.world.service.inboxInputs(),
      issues: t.world.issues.byKeys(['NW-1']),
      captures: t.captures.list(),
    });
    const built = buildInbox(inputs());
    expect(built.items).toMatchObject([
      {
        id: 'capture:cap-1',
        group: 'capture',
        issue: { key: 'NW-1' },
        capture: { title: 'Invoice totals', who: 'Ana Pop' },
        unread: true,
      },
      {
        id: 'capture:cap-2',
        group: 'capture',
        capture: { title: 'Loose note', who: null },
      },
    ]);
    expect(built.items[1].issue).toBeUndefined();
    // Done clears it, as any item.
    const inbox = createMutations({
      inbox: t.world.inbox,
      current: () => buildInbox(inputs()),
    });
    inbox.inboxClear.run({ ids: ['capture:cap-1'], how: 'done' });
    expect(buildInbox(inputs()).items.map((item) => item.id)).toEqual([
      'capture:cap-2',
    ]);
  });
});
