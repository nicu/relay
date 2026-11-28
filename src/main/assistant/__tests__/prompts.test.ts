// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { Effect } from '../../../shared/access';
import { toolHarness } from '../../mcp/__tests__/harness';
import {
  builtinInstructions,
  builtinRequest,
  chatInstructions,
  NO_TAGS,
  NO_TOOLS,
  type OfferedTools,
} from '../prompts';
import { assistantRuleTools } from '../rule-tools';
import type { IssueContext } from '../protocol';

const issue = (key: string, summary: string): IssueContext => ({
  key,
  summary,
  type: 'Story',
  status: 'To Do',
  labels: [],
  components: [],
  description: `About ${key}`,
  comments: [],
  fields: [],
});

/** Every tool the Assistant may hold, by what it does: MCP's and its own rule card. */
const MODES: OfferedTools = new Map<string, Effect>(
  [
    ...toolHarness().tools,
    ...assistantRuleTools({
      commands: { run: async () => undefined },
      queries: { rules: () => ({ rules: [] }) } as never,
      propose: () => undefined,
    }),
  ].map((tool) => [tool.name, tool.mode]),
);
const ALL_TOOLS = [...MODES.keys()];
/** What the Assistant is offered at Read: reads and drafts, its rule card. */
const READ: OfferedTools = new Map(
  [...MODES].filter(([, effect]) => effect === 'read' || effect === 'draft'),
);
/** And at Read & write: every tool. */
const READ_WRITE = MODES;
const without = (tools: OfferedTools, ...names: string[]): OfferedTools =>
  new Map([...tools].filter(([name]) => !names.includes(name)));
/** Just these tools, each with what it does. */
const offer = (...names: string[]): OfferedTools =>
  new Map(names.map((name) => [name, MODES.get(name) ?? 'read']));

const chat = (tools: OfferedTools, more = {}) =>
  chatInstructions({ scope: undefined, withCode: false, tools, ...more });

/** Every tool name the text names. */
const named = (text: string) =>
  ALL_TOOLS.filter((name) => new RegExp(`\\b${name}\\b`).test(text));

describe('instructions', () => {
  it('tell every chat how to read an issue it doesn’t hold', () => {
    for (const text of [
      chat(READ),
      chatInstructions({
        scope: { kind: 'myWork' },
        withCode: true,
        tools: READ,
      }),
    ]) {
      expect(text).toContain('#PAY-12');
      expect(text).toContain('get_issue');
      expect(text).toContain('parent = PAY-12');
    }
  });

  it('give each tagged issue its own section, and say which turn is for which', () => {
    const text = chat(READ, {
      tags: {
        issues: [issue('PAY-12', 'Login fails'), issue('PAY-14', 'Logout')],
        missing: ['OPS-3'],
        leftOut: ['PAY-1'],
        target: 'PAY-14',
      },
    });
    expect(text).toContain('# Issue PAY-12: Login fails');
    expect(text).toContain('# Issue PAY-14: Logout (this turn is for it)');
    expect(text).toContain('About PAY-12');
    expect(text).toMatch(/# Tagged, not in Relay\nOPS-3: .*get_issue/);
    expect(text).toMatch(/# Tagged earlier\nPAY-1: left out/);
    expect(text).toContain('is for PAY-14');
  });

  it('offer code tools only with a repository to read', () => {
    expect(
      chatInstructions({ scope: undefined, withCode: true, tools: READ }),
    ).toContain('Code tools read');
    expect(chat(READ)).not.toContain('Code tools read');
  });

  it('help write a draft issue when the turn is for one', () => {
    const tags = {
      issues: [issue('D-1', 'New')],
      missing: [],
      leftOut: [],
      target: 'D-1',
    };
    expect(chat(READ_WRITE, { tags })).toContain('set_fields');
    // At Read nothing fills it in: the model says what it would set.
    const read = chat(READ, { tags });
    expect(read).toContain('is a draft');
    expect(read).not.toContain('set_fields');
    expect(read).toContain("You can't change it here");
  });
});

describe('instructions name only the tools offered', () => {
  const missing = {
    ...NO_TAGS,
    missing: ['OPS-3'],
  };

  it('never name search_jira while Jira searches are off', () => {
    const tools = without(READ, 'search_jira');
    for (const scope of [
      undefined,
      { kind: 'project', key: 'NW' },
      { kind: 'sprint', name: 'Sprint 4' },
      { kind: 'jql', jql: 'project = NW' },
      { kind: 'rule', id: 'r1' },
    ] as const) {
      const text = chatInstructions({
        scope,
        withCode: false,
        tools,
        tags: missing,
      });
      expect(text).not.toContain('search_jira');
      expect(text).toContain('Jira searches are off');
    }
    expect(chat(tools)).toContain('list_epic_issues lists its issues');
    expect(
      chatInstructions({
        scope: { kind: 'project', key: 'NW' },
        withCode: false,
        tools,
      }),
    ).toContain('search_issues ("project:NW")');
  });

  it('read a release with get_release_readiness, by its name', () => {
    const text = chatInstructions({
      scope: { kind: 'release', name: '4.2' },
      withCode: false,
      tools: new Map([...READ, ...offer('get_release_readiness')]),
    });
    expect(text).toContain('The release 4.2');
    expect(text).toContain('get_release_readiness ({"release": "4.2"})');
    expect(
      chatInstructions({
        scope: { kind: 'release', name: '4.2' },
        withCode: false,
        tools: without(READ, 'get_release_readiness'),
      }),
    ).not.toContain('get_release_readiness');
  });

  it('name search_jira once it is offered', () => {
    const text = chatInstructions({
      scope: { kind: 'project', key: 'NW' },
      withCode: false,
      tools: READ,
      tags: missing,
    });
    expect(text).toContain('search_jira ("project = NW")');
    expect(text).toContain('search_jira `key = OPS-3` first');
    expect(text).not.toContain('Jira searches are off');
  });

  it('give no change guidance at Read', () => {
    const text = chat(READ);
    expect(text).toContain("You can't change Jira");
    expect(text).not.toContain('write tools');
    expect(text).not.toContain('browser_page_call');
    for (const name of named(text)) expect(READ.has(name)).toBe(true);
  });

  it('give it at Read & write', () => {
    const text = chat(READ_WRITE);
    expect(text).toContain('you may change Jira with the write tools');
  });

  it('leave out what is ticked off', () => {
    const text = chat(
      without(READ, 'draft_rule', 'generate_timesheet_drafts', 'get_issue'),
      { tags: missing },
    );
    for (const name of [
      'draft_rule',
      'generate_timesheet_drafts',
      'get_issue',
    ]) {
      expect(text).not.toContain(name);
    }
    expect(text).toContain("You can't draft rules here");
    expect(text).toContain("You can't read it here");
    expect(chat(without(READ, 'search_jira'), { tags: missing })).toContain(
      "You can't read it here while Jira searches are off",
    );
  });

  it('take the rule steps from the rule tools offered', () => {
    const text = chat(READ);
    expect(text).toMatch(/1\. Resolve every status .*find_status/);
    expect(text).toContain('propose_rule it');
    const rule = chatInstructions({
      scope: { kind: 'rule', id: 'r1' },
      withCode: false,
      tools: without(READ, 'check_rule'),
    });
    expect(rule).toContain('then propose_rule it');
    expect(rule).not.toContain('check_rule');
  });

  it('say nothing of tools to a turn with none', () => {
    const text = chat(NO_TOOLS, { tags: missing });
    expect(named(text)).toEqual([]);
    expect(text).toContain('You have no tools here');
  });

  it('give a Built-in model only its own tools', () => {
    const offered = offer('get_issue', 'search_issues', 'list_issues');
    const text = builtinInstructions({ scope: undefined, tools: offered });
    expect(named(text).sort()).toEqual([...offered.keys()].sort());
    expect(
      named(builtinInstructions({ scope: undefined, tools: NO_TOOLS })),
    ).toEqual([]);
    expect(builtinRequest(missing, 'Asked', offered)).not.toContain(
      'search_jira',
    );
  });
});
