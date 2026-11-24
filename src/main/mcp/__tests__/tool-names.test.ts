// @vitest-environment node
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { MCP_TOOL_GROUPS } from '../../../shared/mcp';
import { toolHarness } from './harness';

// Clients depend on these names, and on the order they're listed in.
const TOOLS = [
  'list_issues',
  'search_issues',
  'list_epic_issues',
  'jql_search',
  'get_issue',
  'get_comments',
  'list_comments',
  'search',
  'get_inbox',
  'get_worklogs',
  'get_notifications',
  'get_sync_status',
  'get_errors',
  'refresh',
  'settings_get',
  'get_request',
  'inbox_mark_read',
  'inbox_mark_unread',
  'inbox_done',
  'inbox_dismiss',
  'inbox_snooze',
  'inbox_wake',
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
  'add_link',
  'remove_link',
  'remove_attachment',
  'log_work',
  'edit_worklog',
  'delete_worklog',
  'get_activity',
  'get_standup',
  'get_timesheet_drafts',
  'generate_timesheet_drafts',
  'add_timesheet_drafts',
  'accept_timesheet_drafts',
  'discard_timesheet_drafts',
  'rules_list',
  'rules_get',
  'rules_export',
  'rules_history',
  'rules_run',
  'rules_find_status',
  'rules_draft',
  'rules_check',
  'rules_save',
  'rules_delete',
  'rules_toggle',
  'rules_reorder',
  'rules_import',
  'rules_resort',
  'tabs_list',
  'tabs_open',
  'tabs_close',
  'tabs_pin',
  'skills_list',
  'skills_save',
  'skills_delete',
  'chats_list',
  'chats_get',
  'chats_delete',
  'release_readiness',
  'decisions_list',
  'decisions_add',
  'timers_list',
  'timer_start',
  'timer_stop',
  'playbooks_list',
  'playbook_plan',
  'changes_propose',
  'handover',
  'triage_suggestions',
  'browser_tabs',
  'browser_page_tools',
  'browser_open',
  'browser_back',
  'browser_wait_for_user',
  'browser_page_call',
  'browser_wait_for_tools',
  'browser_screenshot',
  'browser_record_start',
  'browser_record_stop',
  'browser_video_start',
  'browser_video_stop',
];

/** Tools docs/mcp-server.md doesn't name yet. TODO(Phase 10): document them. */
const UNDOCUMENTED = new Set<string>([]);

describe('the toolset', () => {
  const { tools } = toolHarness();

  it('keeps every tool, in order', () => {
    expect(tools.map((tool) => tool.name)).toEqual(TOOLS);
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

  it('keeps who gets a tool: read, local to every reader, write', () => {
    const modes = Object.fromEntries(tools.map((t) => [t.name, t.mode]));
    expect(modes).toMatchObject({
      get_issue: 'read',
      find_people: 'read',
      list_issue_drafts: 'read',
      create_issue_draft: 'local',
      discard_issue_drafts: 'local',
      set_field: 'local',
      set_fields: 'local',
      assign_issue: 'local',
      add_comment: 'local',
      link_issues: 'local',
      unlink_issues: 'local',
      transition_issue: 'write',
      publish_issue_drafts: 'write',
      edit_comment: 'write',
      delete_worklog: 'write',
      rules_save: 'write',
      release_readiness: 'read',
      changes_propose: 'write',
      decisions_list: 'read',
      decisions_add: 'local',
      timers_list: 'read',
      timer_start: 'local',
      timer_stop: 'local',
      playbooks_list: 'read',
      playbook_plan: 'read',
      handover: 'read',
      browser_tabs: 'read',
      browser_page_tools: 'read',
      browser_page_call: 'write',
      browser_open: 'read',
      browser_wait_for_user: 'read',
      browser_screenshot: 'read',
      browser_record_start: 'read',
      browser_record_stop: 'read',
      browser_video_start: 'read',
      browser_video_stop: 'read',
    });
  });
});
