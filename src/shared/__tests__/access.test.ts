import { describe, expect, it } from 'vitest';
import {
  allows,
  EFFECT_ASKS,
  lowerLevel,
  mayRunPlugin,
  sharedAssistantLevel,
  widens,
} from '../access';
import {
  COMMAND_EFFECTS,
  callEffect,
  isJiraMutation,
  mayMutate,
  mayQuery,
  mayRunCommand,
  MUTATION_ACCESS,
  QUERY_ACCESS,
} from '../reach';
import { COMMANDS } from '../commands';
import type { MutationName } from '../data/mutations';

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
      browser: true,
    });
  });
});

describe('what a plugin may reach directly', () => {
  it.each([
    ['mcpRequests', 'review'],
    ['changeSets', 'review'],
    ['ruleAsks', 'review'],
    ['captures', 'records'],
    ['settingsInfo', 'window'],
  ] as const)('never reads %s, saying why', (query, reason) => {
    expect(QUERY_ACCESS[query]).toBe(reason);
    expect(mayQuery('read-write', query)).toBe(false);
  });

  it('reads what MCP’s tools read: rules, skills, chats, errors, drafts', () => {
    for (const query of [
      'rules',
      'skills',
      'conversations',
      'errors',
      'worklogDrafts',
      'handover',
    ] as const)
      expect(mayQuery('read', query)).toBe(true);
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
    ['mcpRequestApprove', 'review'],
    ['mcpRequestDeny', 'review'],
    ['changeSetApply', 'review'],
    ['changeSetDismiss', 'review'],
    ['ruleAskDismiss', 'review'],
    ['skillsImport', 'library'],
    ['captureDelete', 'records'],
    ['issueAttachmentAdd', 'files'],
    ['inboxClearAll', 'window'],
    ['inboxClear', 'command'],
  ] as const)('never runs %s, saying why', (mutation, reason) => {
    expect(MUTATION_ACCESS[mutation]).toMatchObject({ leftOut: reason });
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

  it('a read plugin runs only drafts, which stay in Relay', () => {
    const run = (Object.keys(MUTATION_ACCESS) as MutationName[]).filter(
      (name) => mayMutate('read', name),
    );
    expect(run.length).toBeGreaterThan(0);
    for (const name of run) expect(callEffect(name)).toBe('draft');
  });

  it('runs only main commands it is given, by level', () => {
    for (const id of Object.keys(COMMAND_EFFECTS))
      expect(COMMANDS[id as keyof typeof COMMANDS].host).toBe('main');
    expect(mayRunCommand('read', 'people.search')).toBe(true);
    expect(mayRunCommand('read', 'issues.move')).toBe(false);
    expect(mayRunCommand('read-write', 'issues.move')).toBe(true);
    // A plugin walking statuses: only one that may write.
    expect(mayRunCommand('read', 'issues.moveNow')).toBe(false);
    expect(mayRunCommand('read-write', 'issues.moveNow')).toBe(true);
    for (const id of [
      'plugins.run',
      'plugins.setAccess',
      'settings.set',
      'settings.removeAllData',
    ] as const)
      expect(mayRunCommand('read-write', id)).toBe(false);
  });

  it('reaches Jira search only with Allow Jira searches', () => {
    expect(mayRunCommand('read-write', 'issues.jqlSearch')).toBe(false);
    expect(mayRunCommand('read', 'issues.jqlSearch', true)).toBe(true);
  });
});

describe('plugins’ commands as tools', () => {
  it('a plugin command never runs for a caller below its plugin', () => {
    expect(mayRunPlugin('read', 'read')).toBe(true);
    expect(mayRunPlugin('read', 'read-write')).toBe(false);
    expect(mayRunPlugin('read-write', 'read-write')).toBe(true);
    expect(mayRunPlugin('read-write', 'off')).toBe(false);
  });
});

describe('sharedAssistantLevel', () => {
  it('is the lowest the Assistant and the clients had, an off client aside', () => {
    expect(sharedAssistantLevel('read-write', ['read'])).toBe('read');
    expect(sharedAssistantLevel('read-write', ['read-write', 'off'])).toBe(
      'read-write',
    );
    expect(sharedAssistantLevel('read', ['read-write'])).toBe('read');
    expect(sharedAssistantLevel('off', [])).toBe('off');
  });
});
