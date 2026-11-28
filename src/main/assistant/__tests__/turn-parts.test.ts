// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import type { ConversationMessage } from '../../../shared/conversations';
import {
  DEFAULT_PREFERENCES,
  type Preferences,
} from '../../../shared/settings';
import { MockMessage, MockTurn } from '../../../test/conversations';
import type { McpToolDef } from '../../mcp/types';
import { lastPick, projectOf, scopeProject } from '../chat-project';
import {
  dataTools,
  draftHomeText,
  answerDataTool,
  runDataTool,
  seesPictures,
  toolSpec,
  withDraftHome,
} from '../data-tools';
import { turnHistory } from '../turn-history';
import { modelEndpoint } from '../turn-request';
import { createTurnStore, pruneTurns, type Turns } from '../turn-store';
import { MockConversation } from '../../../test/conversations';

const prefs = (change: Partial<Preferences> = {}) => ({
  ...DEFAULT_PREFERENCES,
  ...change,
});

const tool = (name: string, more: Partial<McpToolDef> = {}): McpToolDef => ({
  name,
  description: name,
  mode: 'read',
  input: {},
  run: async () => ({ ok: true, data: null }),
  ...more,
});

describe('the turn store', () => {
  const finished = (n: number) =>
    MockTurn({ id: `t${n}`, state: 'done', endedAt: n });

  it('keeps the 20 newest finished turns, and every active one', () => {
    const all: Turns = { live: MockTurn({ id: 'live', queuedAt: 0 }) };
    for (let n = 1; n <= 22; n++) all[`t${n}`] = finished(n);
    const kept = pruneTurns(all);
    expect(kept.live).toBeDefined();
    expect(kept.t1).toBeUndefined();
    expect(kept.t2).toBeUndefined();
    expect(kept.t3).toBeDefined();
    expect(Object.keys(kept)).toHaveLength(21);
  });

  it('changes nothing about a turn it doesn’t hold', () => {
    let held: Turns = {};
    const set = vi.fn((next: Turns) => {
      held = next;
    });
    const store = createTurnStore({ get: () => held, set });
    store.update('nope', (t) => t);
    expect(set).not.toHaveBeenCalled();
  });
});

describe('a turn’s history', () => {
  const text = () => '';
  const user = (id: string) => MockMessage({ id, role: 'user', text: id });

  it('leaves out failed and empty answers, and what the system said', () => {
    const history = turnHistory(
      [
        user('asked'),
        MockMessage({ id: 'bad', error: 'No', text: 'x' }),
        MockMessage({ id: 'empty', text: '  ' }),
        MockMessage({ id: 'sys', role: 'system', text: 'Note' }),
        MockMessage({ id: 'good', text: 'Yes' }),
        user('now'),
      ],
      { requestId: 'now', regenerate: false },
      [],
      (m) => m.text,
    );
    expect(history).toEqual([
      { role: 'user', text: 'asked' },
      { role: 'assistant', text: 'Yes' },
    ]);
  });

  it('replays an edited draft as its text', () => {
    const [answer] = turnHistory(
      [
        MockMessage({
          text: 'Written',
          draft: {
            issueKey: 'NW-1',
            target: { kind: 'comment' },
            text: 'Edited',
            state: 'draft',
          },
        }),
      ],
      { requestId: 'now', regenerate: false },
      [],
      text,
    );
    expect(answer).toEqual({ role: 'assistant', text: 'Edited' });
  });

  it('holds the newest 40 messages and the newest 4 tool results', () => {
    const toolMessage = (n: number): ConversationMessage =>
      MockMessage({
        id: `tool${n}`,
        role: 'tool',
        text: `${n}`,
        tool: { name: 'read', input: {} },
      });
    const messages = [
      ...Array.from({ length: 50 }, (_, n) =>
        MockMessage({ id: `a${n}`, text: `a${n}` }),
      ),
      ...Array.from({ length: 6 }, (_, n) => toolMessage(n)),
    ];
    const history = turnHistory(
      messages,
      { requestId: 'now', regenerate: false },
      [],
      text,
    );
    expect(history.filter((m) => m.role === 'tool')).toHaveLength(4);
    expect(history.filter((m) => m.role === 'assistant')).toHaveLength(34);
    expect(history.find((m) => m.role === 'tool')).toMatchObject({
      output: '2',
    });
  });

  it('leaves out a request held by a repository question', () => {
    const history = turnHistory(
      [
        user('held'),
        MockMessage({
          id: 'q',
          role: 'system',
          repoQuestion: {
            kind: 'ambiguous',
            projectKey: 'NW',
            candidates: [],
            paused: { turnId: 't', requestId: 'held', regenerate: false },
          },
        }),
        user('now'),
      ],
      { requestId: 'now', regenerate: false },
      [],
      (m) => m.text,
    );
    expect(history).toEqual([]);
  });

  it('leaves out a request held by “Which issue is this for?”', () => {
    const history = turnHistory(
      [
        user('held'),
        MockMessage({
          id: 'q',
          role: 'system',
          targetQuestion: {
            candidates: ['NW-1', 'NW-2'],
            paused: { turnId: 't', requestId: 'held', regenerate: false },
          },
        }),
        user('now'),
      ],
      { requestId: 'now', regenerate: false },
      [],
      (m) => m.text,
    );
    expect(history).toEqual([]);
  });
});

describe('a conversation’s data tools', () => {
  const all = [
    tool('search_issues'),
    tool('refresh'),
    tool('get_settings'),
    tool('list_rules'),
    tool('draft_rule'),
    tool('preview_rules'),
    tool('get_rule_history'),
    tool('save_rule', { mode: 'setup', assistantLeftOut: 'proposes' }),
    tool('add_timesheet_drafts', { mode: 'draft' }),
    tool('mark_done', { mode: 'local' }),
    tool('add_comment', { mode: 'jira' }),
    tool('open_tabs', { mode: 'local' }),
    tool('off_in_settings', { available: () => false }),
  ];
  const names = (tools: McpToolDef[]) => tools.map((t) => t.name);

  it('reads and drafts by default, as a client at Read does', () => {
    expect(names(dataTools(all, prefs()))).toEqual([
      'search_issues',
      'refresh',
      'get_settings',
      'list_rules',
      'draft_rule',
      'preview_rules',
      'get_rule_history',
      'add_timesheet_drafts',
    ]);
  });

  it('adds changes with Read & write; rules it proposes instead of saving', () => {
    expect(
      names(dataTools(all, prefs({ assistantAccess: 'read-write' }))),
    ).toEqual([
      'search_issues',
      'refresh',
      'get_settings',
      'list_rules',
      'draft_rule',
      'preview_rules',
      'get_rule_history',
      'add_timesheet_drafts',
      'mark_done',
      'add_comment',
      'open_tabs',
    ]);
  });

  it('gives none while it is off, and none ticked off', () => {
    expect(dataTools(all, prefs({ assistantAccess: 'off' }))).toEqual([]);
    expect(
      names(dataTools(all, prefs({ disabledTools: ['draft_rule'] }))),
    ).not.toContain('draft_rule');
  });

  it('fills a draft’s project and epic unless the model says otherwise', async () => {
    const run = vi.fn<McpToolDef['run']>(async () => ({ ok: true, data: 1 }));
    const [create] = withDraftHome([tool('create_issue_draft', { run })], {
      project: 'NW',
      epic: 'NW-1',
    });
    await create.run({ summary: 'S' }, {} as never);
    await create.run({ project: 'OPS' }, {} as never);
    expect(run.mock.calls.map(([args]) => args)).toEqual([
      { project: 'NW', epic: 'NW-1', summary: 'S' },
      { project: 'OPS', epic: 'NW-1' },
    ]);
  });

  it('says where drafts go in the instructions', () => {
    expect(draftHomeText({ project: 'NW' })).toContain('project NW');
    expect(draftHomeText(null)).toContain('no epic');
  });

  it('hands the worker a schema with no draft named', () => {
    const spec = toolSpec(tool('t', { input: { a: z.string() } }));
    expect(spec.inputSchema.$schema).toBeUndefined();
    expect(spec.inputSchema.required).toEqual(['a']);
  });

  it('turns a tool’s failure into words, and cuts a long answer', async () => {
    const run = (result: McpToolDef['run']) =>
      runDataTool(
        new Map([['t', tool('t', { run: result })]]),
        't',
        {},
        prefs(),
      );
    expect(await run(async () => ({ ok: false, error: 'Nope' }))).toBe(
      'Error: Nope',
    );
    expect(
      await run(async () => {
        throw new Error('Boom');
      }),
    ).toBe('Error: Boom');
    const long = await run(async () => ({
      ok: true,
      data: 'x'.repeat(20_000),
    }));
    expect(long).toHaveLength(16_000 + '\n… (cut)'.length);
  });

  it('keeps a picture from the model, and tells it the user has it', async () => {
    const text = await runDataTool(
      new Map([
        [
          'shot',
          tool('shot', {
            run: async () => ({
              ok: true,
              data: { tab: 'c1.7', capture: 'id' },
              images: [{ mimeType: 'image/png', data: 'AAAA' }],
            }),
          }),
        ],
      ]),
      'shot',
      {},
      prefs(),
    );
    const read = JSON.parse(text);
    expect(read).toMatchObject({ tab: 'c1.7', capture: 'id' });
    expect(read.picture).toMatch(
      /shown to the user.*don’t describe it, link it/,
    );
    expect(text).not.toContain('AAAA');
  });

  describe('a picture', () => {
    const shot = (data = 'AAAA') =>
      tool('browser_screenshot', {
        run: async () => ({
          ok: true,
          data: { tab: 'c1.7', capture: 'id' },
          images: [{ mimeType: 'image/png', data }],
        }),
      });
    const snapshot = tool('browser_snapshot', {
      run: async () => ({
        ok: true,
        data: { tab: 'c1.7', outline: '- button "Pay" [ref=4]' },
      }),
    });

    it('goes to a model that takes pictures, told it may look', async () => {
      const answered = await answerDataTool(
        new Map([['browser_screenshot', shot()]]),
        'browser_screenshot',
        { tab: 'c1.7' },
        prefs(),
        { pictures: true },
      );
      expect(answered.images).toEqual([
        { mimeType: 'image/png', data: 'AAAA' },
      ]);
      expect(JSON.parse(answered.text).picture).toMatch(/attached: look at it/);
      expect(answered.text).not.toContain('AAAA');
    });

    it('stays the user’s for any other, the page as text instead', async () => {
      const answered = await answerDataTool(
        new Map([
          ['browser_screenshot', shot()],
          ['browser_snapshot', snapshot],
        ]),
        'browser_screenshot',
        { tab: 'c1.7' },
        prefs(),
      );
      expect(answered.images).toBeUndefined();
      const read = JSON.parse(answered.text);
      expect(read.picture).toMatch(/can’t see it/);
      expect(read.page).toBe('- button "Pay" [ref=4]');
    });

    it('stays the user’s when it’s too large to send', async () => {
      const answered = await answerDataTool(
        new Map([['browser_screenshot', shot('A'.repeat(6 * 1024 * 1024))]]),
        'browser_screenshot',
        { tab: 'c1.7' },
        prefs(),
        { pictures: true },
      );
      expect(answered.images).toBeUndefined();
      expect(JSON.parse(answered.text).picture).toMatch(/can’t see it/);
    });

    it('is sent only to Claude’s API', () => {
      expect(seesPictures({ api: 'anthropic' })).toBe(true);
      expect(seesPictures({ api: 'openai-compatible' })).toBe(false);
      expect(seesPictures({ api: 'builtin' })).toBe(false);
    });
  });

  it('calls the tool as the Assistant, by its row of Settings › Access', async () => {
    const run = vi.fn<McpToolDef['run']>(async () => ({ ok: true, data: 1 }));
    await runDataTool(
      new Map([['t', tool('t', { run })]]),
      't',
      {},
      prefs({ assistantAccess: 'read-write' }),
    );
    expect(run.mock.calls[0][1]).toMatchObject({
      level: 'read-write',
      assistant: true,
    });
  });
});

describe('the model endpoint', () => {
  const none = () => undefined;

  it('says what to set up first', () => {
    expect(() =>
      modelEndpoint({ provider: 'off', baseUrl: '', model: '' }, none),
    ).toThrow('Choose a model in Settings › Model.');
    expect(() =>
      modelEndpoint({ provider: 'anthropic', baseUrl: '', model: 'm' }, none),
    ).toThrow('Add your Claude API key in Settings › Model.');
    expect(() =>
      modelEndpoint({ provider: 'openai', baseUrl: '', model: 'm' }, none),
    ).toThrow('Add your OpenAI API key in Settings › Model.');
  });

  it('won’t send a key over plain http to another computer', () => {
    expect(() =>
      modelEndpoint(
        {
          provider: 'openai-compatible',
          baseUrl: 'http://example.com/v1',
          model: 'm',
        },
        () => 'secret',
      ),
    ).toThrow();
  });

  it('picks the API by provider and trims the model', () => {
    expect(
      modelEndpoint(
        { provider: 'anthropic', baseUrl: '', model: ' claude ' },
        () => 'key',
      ),
    ).toMatchObject({ api: 'anthropic', model: 'claude', apiKey: 'key' });
    expect(
      modelEndpoint(
        {
          provider: 'openai-compatible',
          baseUrl: ' http://localhost:1/v1 ',
          model: 'm',
        },
        none,
      ),
    ).toEqual({
      api: 'openai-compatible',
      baseUrl: 'http://localhost:1/v1',
      model: 'm',
      apiKey: undefined,
    });
  });
});

describe('a chat’s project', () => {
  const queries = {
    issueDetails: ({ key }: { key: string }) => ({
      data: key === 'HELD-1' ? { issue: { projectKey: 'REAL' } } : null,
    }),
  } as never;

  it('is the held issue’s, else from its key', () => {
    expect(projectOf(queries, 'HELD-1')).toBe('REAL');
    expect(projectOf(queries, 'nw-12')).toBe('NW');
  });

  it('is its scope’s, else the one its tags share, else any', () => {
    const of = (change: Parameters<typeof MockConversation>[0]) =>
      scopeProject(queries, MockConversation({ tags: [], ...change }));
    expect(of({ scope: { kind: 'project', key: 'OPS' } })).toBe('OPS');
    expect(of({ tags: ['NW-1', 'NW-2'] })).toBe('NW');
    expect(of({ tags: ['NW-1', 'OPS-2'] })).toBe('*');
    expect(of({ scope: { kind: 'myWork' } })).toBe('*');
  });

  it('remembers a project’s last pick', () => {
    const projectRepos = { NW: ['web'], OPS: ['all'], NONE: [] };
    const held = prefs({ projectRepos });
    expect(lastPick(held, 'NW')).toEqual(['web']);
    expect(lastPick(held, 'OPS')).toBe('all');
    expect(lastPick(held, 'NONE')).toBeUndefined();
    expect(lastPick(held, 'OTHER')).toBeUndefined();
  });
});
