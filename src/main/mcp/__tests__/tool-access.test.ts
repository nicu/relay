// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { allows, LEFT_OUT_REASONS } from '../../../shared/access';
import type { CommandId } from '../../../shared/commands';
import type { MutationName } from '../../../shared/data/mutations';
import { MCP_TOOL_GROUPS } from '../../../shared/mcp';
import {
  callEffect,
  COMMAND_EFFECTS,
  COMMAND_LEFT_OUT,
  mayMutate,
  mayRunCommand,
  MUTATION_ACCESS,
} from '../../../shared/reach';
import { ok, tool } from '../tools/shared';
import { toolHarness } from './harness';

// Each tool says what it does where it is defined (`tool({ calls, effect,
// assistantLeftOut, jiraSearch })`): these check the built toolset.
describe('each MCP tool’s access, from its definition', () => {
  const { tools } = toolHarness();
  const byName = new Map(tools.map((one) => [one.name, one]));
  const mode = (name: string) => byName.get(name)?.mode;
  const mayCall = (level: 'off' | 'read' | 'read-write', name: string) => {
    const found = byName.get(name);
    return !!found && allows(level, found.mode);
  };
  const called = tools.flatMap((one) => one.calls ?? []);

  it('every listed tool is built with an effect, and every built one is listed', () => {
    const grouped = MCP_TOOL_GROUPS.flatMap((group) => group.tools);
    expect(tools.map((one) => one.name).sort()).toEqual([...grouped].sort());
    for (const one of tools) expect(one.mode, one.name).toBeTruthy();
  });

  it('derives a tool’s effect from what it calls, unless it says its own', () => {
    expect(mode('add_comment')).toBe(callEffect('issueCommentAdd'));
    expect(mode('open_tabs')).toBe('local');
    expect(mode('set_field')).toBe('jira');
    // A new draft issue stays in Relay, though it calls issueCreate.
    expect(mode('create_issue_draft')).toBe('draft');
  });

  it('can’t be built without its calls or its effect', () => {
    expect(() =>
      tool({ name: 'undecided', description: '', input: {}, run: () => ok(1) }),
    ).toThrow('No access decided for the MCP tool undecided');
  });

  it('leaves the Assistant out of the rule writes only, saying why', () => {
    const leftOut = Object.fromEntries(
      tools.flatMap((one) =>
        one.assistantLeftOut ? [[one.name, one.assistantLeftOut]] : [],
      ),
    );
    expect(leftOut).toEqual({
      save_rule: 'proposes',
      import_rules: 'proposes',
      delete_rules: 'proposes',
      set_rules_enabled: 'proposes',
      reorder_rules: 'proposes',
      apply_rules: 'proposes',
    });
    for (const reason of Object.values(leftOut))
      expect(LEFT_OUT_REASONS[reason]).toBeTruthy();
  });

  it('gates search_jira, and only it, on Allow Jira searches', () => {
    expect(
      tools.filter((one) => one.jiraSearch).map((one) => one.name),
    ).toEqual(['search_jira']);
  });

  it('a read client gets reads, drafts and proposals, never changes', () => {
    expect(mayCall('read', 'get_issue')).toBe(true);
    expect(mayCall('read', 'create_issue_draft')).toBe(true);
    expect(mayCall('read', 'propose_changes')).toBe(true);
    for (const name of [
      'add_comment',
      'assign_issue',
      'set_field',
      'link_issues',
      'edit_comment',
      'open_tabs',
      'start_timer',
      'mark_done',
      'browser_page_call',
      'save_skill',
      'save_rule',
    ])
      expect(mayCall('read', name), name).toBe(false);
    expect(mayCall('off', 'get_issue')).toBe(false);
    expect(mayCall('read-write', 'no_such_tool')).toBe(false);
  });

  it('a plugin runs every mutation an MCP tool runs, at the same level: the same reach', () => {
    const mutations = called.filter(
      (name) => !name.includes('.'),
    ) as MutationName[];
    expect(mutations.length).toBeGreaterThan(0);
    for (const name of mutations) {
      expect(MUTATION_ACCESS[name], name).toBeTypeOf('string');
      expect(mayMutate('read-write', name), name).toBe(true);
    }
  });

  it('a plugin runs every command an MCP tool runs, unless it says why not', () => {
    const commands = called.filter((name) => name.includes('.')) as CommandId[];
    expect(commands.length).toBeGreaterThan(0);
    for (const id of commands) {
      expect(COMMAND_EFFECTS[id], id).toBeDefined();
      expect(
        mayRunCommand('read-write', id) || !!COMMAND_LEFT_OUT[id],
        id,
      ).toBe(true);
    }
    expect(mayRunCommand('read-write', 'browser.pageCall')).toBe(false);
  });
});
