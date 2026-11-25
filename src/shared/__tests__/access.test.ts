import { describe, expect, it } from 'vitest';
import {
  allows,
  COMMAND_ACCESS,
  EFFECT_ASKS,
  isJiraMutation,
  lowerLevel,
  mayCallTool,
  mayMutate,
  mayQuery,
  mayRunCommand,
  mayRunPlugin,
  MUTATION_ACCESS,
  QUERY_ACCESS,
  TOOL_EFFECTS,
  widens,
} from '../access';
import { COMMANDS } from '../commands';
import type { MutationName } from '../data/mutations';
import { MCP_TOOL_GROUPS } from '../mcp';

const MCP_TOOL_GROUPS_CHECK = MCP_TOOL_GROUPS.flatMap((group) => group.tools);

describe('levels', () => {
  it('off allows nothing; read reads and drafts; read & write everything', () => {
    expect(allows('off', 'read')).toBe(false);
    expect(allows('read', 'read')).toBe(true);
    expect(allows('read', 'draft')).toBe(true);
    for (const effect of ['local', 'setup', 'jira', 'external'] as const) {
      expect(allows('read', effect)).toBe(false);
      expect(allows('read-write', effect)).toBe(true);
    }
  });

  it('orders levels', () => {
    expect(lowerLevel('read-write', 'read')).toBe('read');
    expect(lowerLevel('off', 'read-write')).toBe('off');
    expect(widens('read', 'read-write')).toBe(true);
    expect(widens('read-write', 'read')).toBe(false);
    expect(widens('read', 'read')).toBe(false);
  });

  it('asks first for what reaches Jira, acts outside, or changes setup', () => {
    expect(EFFECT_ASKS).toEqual({
      read: false,
      draft: false,
      local: false,
      setup: true,
      jira: true,
      external: true,
    });
  });
});

describe('what a plugin may reach directly', () => {
  it.each([
    'mcpRequests',
    'conversations',
    'conversation',
    'errors',
    'captures',
    'settingsInfo',
    'changeSets',
    'skills',
    'rules',
  ] as const)('never reads %s', (query) => {
    expect(QUERY_ACCESS[query]).toBeNull();
    expect(mayQuery('read-write', query)).toBe(false);
  });

  it('reads Jira data at Read, nothing when off', () => {
    for (const query of [
      'worklogs',
      'issueDetails',
      'issueList',
      'searchIssues',
    ] as const) {
      expect(mayQuery('read', query)).toBe(true);
      expect(mayQuery('off', query)).toBe(false);
    }
  });

  it.each([
    'mcpRequestApprove',
    'mcpRequestDeny',
    'changeSetApply',
    'changeSetDismiss',
    'rulesImport',
    'ruleCreate',
    'ruleDelete',
    'skillsImport',
    'skillCreate',
    'captureDelete',
    'conversationDelete',
    'worklogDraftsAccept',
    'issueDraftPublish',
    'inboxClearAll',
  ] as const)('never runs %s', (mutation) => {
    expect(MUTATION_ACCESS[mutation]).toMatchObject({ windowOnly: true });
    expect(mayMutate('read-write', mutation)).toBe(false);
  });

  it('knows which mutations change Jira, whoever may run them', () => {
    const jira = (Object.keys(MUTATION_ACCESS) as MutationName[]).filter(
      isJiraMutation,
    );
    for (const name of [
      'issueCommentAdd',
      'issueCommentDelete',
      'issueTransition',
      'worklogDelete',
      'issueAttachmentRemove',
      'issueDraftPublish',
      'worklogDraftsAccept',
    ] as const)
      expect(jira).toContain(name);
    for (const name of [
      'timerStart',
      'inboxClear',
      'ruleSave',
      'issueDraftDiscard',
    ] as const)
      expect(jira).not.toContain(name);
  });

  it('edits issues, comments, worklogs and fields only at Read & write', () => {
    for (const mutation of [
      'issueSetField',
      'issueTransition',
      'issueAssign',
      'issueCommentAdd',
      'issueCommentEdit',
      'worklogAdd',
      'worklogEdit',
      'timerStart',
    ] as const) {
      expect(mayMutate('read-write', mutation)).toBe(true);
      expect(mayMutate('read', mutation)).toBe(false);
    }
  });

  it('a read plugin runs no mutation at all', () => {
    for (const name of Object.keys(MUTATION_ACCESS))
      expect(mayMutate('read', name as keyof typeof MUTATION_ACCESS)).toBe(
        false,
      );
  });

  it('runs only main commands it is given, by level', () => {
    for (const id of Object.keys(COMMAND_ACCESS))
      expect(COMMANDS[id as keyof typeof COMMANDS].host).toBe('main');
    expect(mayRunCommand('read', 'people.search')).toBe(true);
    expect(mayRunCommand('read', 'issues.move')).toBe(false);
    expect(mayRunCommand('read-write', 'issues.move')).toBe(true);
    for (const id of [
      'plugins.run',
      'plugins.setAccess',
      'settings.set',
      'mcp.setClientAccess',
      'settings.removeAllData',
    ] as const)
      expect(mayRunCommand('read-write', id)).toBe(false);
  });

  it('reaches Jira search only with Allow Jira searches', () => {
    expect(mayRunCommand('read-write', 'issues.jqlSearch')).toBe(false);
    expect(mayRunCommand('read', 'issues.jqlSearch', true)).toBe(true);
  });
});

describe('MCP tools', () => {
  it('every listed tool has an effect, and every tool with one is listed', () => {
    for (const name of MCP_TOOL_GROUPS_CHECK)
      expect(TOOL_EFFECTS[name], name).toBeDefined();
    expect(Object.keys(TOOL_EFFECTS).sort()).toEqual(
      [...MCP_TOOL_GROUPS_CHECK].sort(),
    );
  });

  it('a read client gets reads, drafts and proposals, never changes', () => {
    expect(mayCallTool('read', 'get_issue')).toBe(true);
    expect(mayCallTool('read', 'create_issue_draft')).toBe(true);
    expect(mayCallTool('read', 'propose_changes')).toBe(true);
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
      expect(mayCallTool('read', name), name).toBe(false);
    expect(mayCallTool('off', 'get_issue')).toBe(false);
    expect(mayCallTool('read-write', 'no_such_tool')).toBe(false);
  });

  it('a plugin command never runs for a caller below its plugin', () => {
    expect(mayRunPlugin('read', 'read')).toBe(true);
    expect(mayRunPlugin('read', 'read-write')).toBe(false);
    expect(mayRunPlugin('read-write', 'read-write')).toBe(true);
    expect(mayRunPlugin('read-write', 'off')).toBe(false);
  });
});
