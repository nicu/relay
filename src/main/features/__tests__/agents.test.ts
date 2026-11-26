// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import type { Repository } from '../../../shared/assistant';
import type { CommandId, CommandParams } from '../../../shared/commands';
import { DEFAULT_PREFERENCES } from '../../../shared/settings';
import type { Skill } from '../../../shared/skills';
import { CommandBus } from '../../core/commands';
import type { AppContext } from '../../core/context';
import { StoreHub } from '../../core/stores';
import type { Queries } from '../../data/queries';
import type { Outbound } from '../../outbound/outbound';
import { registerAgents } from '../agents';

// The command bus and stores reach for windows; Open in… needs none.
vi.mock('electron', () => ({
  BrowserWindow: { getFocusedWindow: () => null },
  webContents: { getAllWebContents: () => [] },
}));

const PAY: Repository = { id: 'repo-pay', name: 'pay', path: '/code/pay' };
const WEB: Repository = { id: 'repo-web', name: 'web', path: '/code/web' };

const SKILL: Skill = {
  id: 'skill-tests',
  name: 'Testing instructions',
  icon: 'sparkle',
  prompt: 'Write testing instructions.',
  reads: [],
  target: { kind: 'comment' },
  scope: 'issue',
  updatedAt: 0,
};

const ISSUES: Record<string, { projectKey: string; summary: string }> = {
  'PAY-12': { projectKey: 'PAY', summary: 'Fix refund rounding' },
  'PAY-13': { projectKey: 'PAY', summary: 'Refund email' },
  'WEB-4': { projectKey: 'WEB', summary: 'Checkout page' },
};

/** Open in… with the app's own commands faked, and what each was asked. */
function setUp({
  repositories = [] as Repository[],
  projectRepos = {} as Record<string, string[]>,
  installed = true,
} = {}) {
  const commands = new CommandBus();
  const stores = new StoreHub();
  stores.define('app.preferences', {
    ...DEFAULT_PREFERENCES,
    repositories,
    projectRepos,
    claudeCodeIn: 'desktop',
  });
  const ran: { id: CommandId; params: unknown }[] = [];
  const fake = <K extends CommandId>(id: K, result?: unknown) =>
    commands.handle(id, (async (params: CommandParams<K>) => {
      ran.push({ id, params });
      return result;
    }) as never);
  fake('app.openExternal');
  fake('app.copyText');
  fake('app.toast');
  fake('settings.set');
  fake('agents.logHandoff', 'chat-1');
  const opened: string[] = [];
  const outbound = {
    appFor: () => (installed ? 'Claude' : ''),
    open: async (link: { href: string }) => void opened.push(link.href),
  } as unknown as Outbound;
  const queries = {
    skills: () => ({ data: [SKILL] }),
    issueDetails: ({ key }: { key: string }) => ({
      data: ISSUES[key] ? { issue: ISSUES[key] } : null,
    }),
  } as unknown as Queries;
  registerAgents({ commands, stores, outbound } as unknown as AppContext, {
    queries,
  });
  const open = (params: CommandParams<'agents.open'>) =>
    commands.run('agents.open', params, null);
  const asked = (id: CommandId) =>
    ran.filter((entry) => entry.id === id).map((entry) => entry.params);
  /** The prompt the one link opened carried. */
  const promptOf = (href: string) =>
    new URL(href).searchParams.get('q') ??
    new URL(href).searchParams.get('prompt');
  return { open, opened, asked, promptOf };
}

describe('Open in…', () => {
  it("opens Claude with the issue in a line and a pointer to Relay's tools", async () => {
    const { open, opened, asked, promptOf } = setUp();
    const result = await open({ target: 'claude', tags: ['PAY-12'] });
    expect(result).toEqual({ status: 'opened', conversationId: 'chat-1' });
    expect(opened).toHaveLength(1);
    expect(opened[0]).toMatch(/^claude:\/\/claude\.ai\/new\?q=/);
    expect(promptOf(opened[0])).toBe(
      'Work on PAY-12: Fix refund rounding.\n\nUse Relay’s MCP tools (get_issue, get_issue_comments, search_issues, list_issues, search_jira…) to read Jira.',
    );
    expect(asked('agents.logHandoff')).toEqual([
      expect.objectContaining({
        handoff: expect.objectContaining({
          target: 'claude',
          status: 'opened',
          params: { tags: ['PAY-12'] },
        }),
      }),
    ]);
  });

  it("puts a skill's ask first, with where its answer goes", async () => {
    const { open, opened, promptOf, asked } = setUp();
    await open({ target: 'claude', tags: ['PAY-12'], skillId: SKILL.id });
    expect(promptOf(opened[0])).toMatch(
      /^Write testing instructions\.\n\nWrite it as a comment on PAY-12, ready to paste\.\n\nAbout PAY-12: Fix refund rounding\./,
    );
    expect(asked('agents.logHandoff')[0]).toMatchObject({
      title: 'Testing instructions',
      handoff: { ask: 'Testing instructions' },
    });
  });

  it('opens a folder app in the only linked repository', async () => {
    const { open, opened } = setUp({ repositories: [PAY] });
    await open({ target: 'claude-code', tags: ['PAY-12'], text: 'Fix it' });
    expect(new URL(opened[0]).searchParams.get('folder')).toBe('/code/pay');
  });

  it("asks which repository when several could be it, then keeps the pick for the issue's project", async () => {
    const { open, opened, asked } = setUp({ repositories: [PAY, WEB] });
    expect(await open({ target: 'codex', tags: ['PAY-12'] })).toEqual({
      status: 'needsRepo',
      repos: [
        { id: 'repo-pay', name: 'pay' },
        { id: 'repo-web', name: 'web' },
      ],
    });
    expect(opened).toEqual([]);

    await open({ target: 'codex', tags: ['PAY-12'], repoId: 'repo-web' });
    expect(new URL(opened[0]).searchParams.get('path')).toBe('/code/web');
    expect(asked('settings.set')).toEqual([
      { key: 'projectRepos', value: { PAY: ['repo-web'] } },
    ]);
  });

  it("uses the project's last pick without asking", async () => {
    const { open, opened } = setUp({
      repositories: [PAY, WEB],
      projectRepos: { PAY: ['repo-pay'] },
    });
    await open({ target: 'codex', tags: ['PAY-12', 'PAY-13'] });
    expect(new URL(opened[0]).searchParams.get('path')).toBe('/code/pay');
  });

  it('opens an app without a folder anywhere, whatever is linked', async () => {
    const { open, opened } = setUp({ repositories: [PAY, WEB] });
    expect(await open({ target: 'claude', tags: ['WEB-4'] })).toMatchObject({
      status: 'opened',
    });
    expect(opened).toHaveLength(1);
  });

  it('copies the prompt when no app takes the link', async () => {
    const { open, opened, asked } = setUp({ installed: false });
    const result = await open({ target: 'claude', text: 'Plan the week' });
    expect(result).toMatchObject({ status: 'copied' });
    expect(opened).toEqual([]);
    expect(asked('app.copyText')).toEqual([
      { text: expect.stringMatching(/^Plan the week\n\nUse Relay’s MCP/) },
    ]);
    expect(asked('app.toast')).toEqual([
      {
        message:
          'Claude Desktop isn’t installed here, so Relay copied the prompt.',
      },
    ]);
  });

  it('hands ChatGPT on the web to the browser through app.openExternal', async () => {
    const { open, opened, asked } = setUp();
    await open({ target: 'chatgpt', tags: ['WEB-4'] });
    expect(opened).toEqual([]);
    expect(asked('app.openExternal')).toEqual([
      { url: expect.stringMatching(/^https:\/\/chatgpt\.com\/\?q=/) },
    ]);
  });

  it("cuts a long ask to the app's limit, marking the cut", async () => {
    const { open, asked, promptOf } = setUp();
    await open({ target: 'chatgpt', text: 'x'.repeat(10_000) });
    const [{ url }] = asked('app.openExternal') as { url: string }[];
    const sent = promptOf(url) ?? '';
    expect(sent).toHaveLength(6000);
    expect(sent.endsWith('\n…')).toBe(true);
  });
});
