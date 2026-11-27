// @vitest-environment node
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { MCP_TOOL_GROUPS } from '../../../shared/mcp';
import { TOOL_EFFECTS } from '../../../shared/access';
import { normalizePreferences } from '../../../shared/settings';
import { toolHarness } from './harness';

// Clients depend on these names, and on the order they're listed in.
const TOOLS = [
  'list_issues',
  'search_issues',
  'list_epic_issues',
  'search_jira',
  'get_issue',
  'get_issue_comments',
  'list_comments',
  'search_all',
  'get_inbox',
  'get_worklogs',
  'get_notifications',
  'get_sync_status',
  'get_errors',
  'refresh',
  'get_settings',
  'get_request',
  'mark_read',
  'mark_unread',
  'mark_done',
  'mark_not_mine',
  'snooze',
  'bring_back',
  'create_issue_draft',
  'list_issue_drafts',
  'publish_issue_drafts',
  'discard_issue_drafts',
  'find_people',
  'transition_issue',
  'assign_issue',
  'set_field',
  'set_fields',
  'add_comment',
  'edit_comment',
  'delete_comment',
  'get_mentions',
  'link_issues',
  'unlink_issues',
  'add_web_link',
  'remove_web_link',
  'remove_attachment',
  'add_worklog',
  'edit_worklog',
  'delete_worklog',
  'get_activity',
  'get_standup',
  'get_timesheet_drafts',
  'generate_timesheet_drafts',
  'add_timesheet_drafts',
  'accept_timesheet_drafts',
  'discard_timesheet_drafts',
  'list_rules',
  'get_rule',
  'export_rules',
  'get_rule_history',
  'preview_rules',
  'find_status',
  'draft_rule',
  'check_rule',
  'save_rule',
  'delete_rules',
  'set_rules_enabled',
  'reorder_rules',
  'import_rules',
  'apply_rules',
  'list_tabs',
  'open_tabs',
  'close_tabs',
  'pin_tabs',
  'list_skills',
  'save_skill',
  'delete_skills',
  'list_chats',
  'get_chat',
  'delete_chats',
  'get_release_readiness',
  'list_decisions',
  'add_decision',
  'list_timers',
  'start_timer',
  'stop_timer',
  'list_playbooks',
  'plan_playbook',
  'run_playbook',
  'propose_changes',
  'get_handover',
  'get_triage_suggestions',
  'browser_tabs',
  'browser_page_tools',
  'browser_open',
  'browser_back',
  'browser_wait_for_user',
  'browser_page_call',
  'browser_snapshot',
  'browser_click',
  'browser_type',
  'browser_press_key',
  'browser_scroll',
  'browser_hover',
  'attach_capture',
  'browser_wait_for_tools',
  'browser_screenshot',
  'browser_record_start',
  'browser_record_stop',
  'browser_video_start',
  'browser_video_stop',
];

/** Tools docs/mcp-server.md doesn't name yet. TODO(Phase 10): document them. */
const UNDOCUMENTED = new Set<string>([]);

/** What a tool's name starts with: the verb, then what it works on. */
const VERBS =
  /^(list|get|search|find|create|add|edit|delete|remove|discard|set|assign|transition|link|unlink|mark|snooze|bring|propose|publish|generate|accept|export|import|preview|draft|check|save|reorder|apply|open|close|pin|start|stop|plan|run|refresh|attach)(_|$)/;

describe('the toolset', () => {
  const harness = toolHarness();
  const tools = harness.tools;

  it('keeps every tool, in order, and no old name', () => {
    expect(tools.map((tool) => tool.name)).toEqual(TOOLS);
  });

  it('names every tool verb first (the browser’s keep their prefix)', () => {
    expect(
      TOOLS.filter((name) => !name.startsWith('browser_') && !VERBS.test(name)),
    ).toEqual([]);
  });

  it('moves a saved list of tools switched off to the new names, under its old key too', () => {
    expect(
      normalizePreferences({
        disabledTools: ['inbox_dismiss', 'list_issues'],
      }).disabledTools,
    ).toEqual(['mark_not_mine', 'list_issues']);
    expect(
      normalizePreferences({
        mcpDisabledTools: ['rules_list'],
        mcpAllowJql: true,
      }),
    ).toMatchObject({ disabledTools: ['list_rules'], allowJiraSearch: true });
  });

  it('files every tool under a group, so none lands in Other', () => {
    const grouped = new Set(MCP_TOOL_GROUPS.flatMap((group) => group.tools));
    expect(TOOLS.filter((name) => !grouped.has(name))).toEqual([]);
  });

  it('names every tool in docs/mcp-server.md', () => {
    const doc = readFileSync(
      path.resolve(__dirname, '../../../../docs/mcp-server.md'),
      'utf8',
    );
    const undocumented = TOOLS.filter(
      (name) => !doc.includes(`\`${name}\``) && !UNDOCUMENTED.has(name),
    );
    expect(undocumented).toEqual([]);
    expect(
      [...UNDOCUMENTED].filter((name) => doc.includes(`\`${name}\``)),
    ).toEqual([]);
  });

  it('files every grouped tool under a tool that exists', () => {
    const grouped = MCP_TOOL_GROUPS.flatMap((group) => group.tools);
    expect(grouped.filter((name) => !TOOLS.includes(name))).toEqual([]);
  });

  it('takes every tool’s effect from the capability table', () => {
    for (const tool of tools)
      expect(tool.mode, tool.name).toBe(TOOL_EFFECTS[tool.name]);
    // Every effect the table names is a tool that exists.
    expect(
      Object.keys(TOOL_EFFECTS).filter(
        (name) => name !== 'propose_rule' && !TOOLS.includes(name),
      ),
    ).toEqual([]);
  });

  it('says what each tool does: reads, drafts, or changes Relay, setup, Jira, a page or the browser', () => {
    const modes = Object.fromEntries(tools.map((t) => [t.name, t.mode]));
    expect(modes).toMatchObject({
      get_issue: 'read',
      create_issue_draft: 'draft',
      propose_changes: 'draft',
      generate_timesheet_drafts: 'draft',
      set_field: 'jira',
      assign_issue: 'jira',
      add_comment: 'jira',
      edit_comment: 'jira',
      link_issues: 'jira',
      transition_issue: 'jira',
      open_tabs: 'local',
      start_timer: 'local',
      mark_done: 'local',
      add_decision: 'local',
      save_rule: 'setup',
      save_skill: 'setup',
      browser_page_call: 'external',
      browser_open: 'browser',
      browser_back: 'browser',
      browser_click: 'browser',
      browser_record_start: 'browser',
      browser_video_start: 'browser',
      browser_snapshot: 'read',
      browser_screenshot: 'read',
      browser_record_stop: 'read',
    });
  });
});
