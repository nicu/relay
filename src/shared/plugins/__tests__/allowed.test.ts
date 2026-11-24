import { describe, expect, it } from 'vitest';
import { PLUGIN_MUTATIONS, PLUGIN_QUERIES } from '../allowed';

describe('what a plugin may reach', () => {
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
    expect(PLUGIN_QUERIES[query]).toBe(false);
  });

  it('reads Jira data, as the Export CSV plugin does', () => {
    for (const query of [
      'worklogs',
      'issueDetails',
      'issueList',
      'searchIssues',
    ] as const)
      expect(PLUGIN_QUERIES[query]).toBe(true);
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
    expect(PLUGIN_MUTATIONS[mutation]).toBe(false);
  });

  it('edits issues, comments, worklogs and fields', () => {
    for (const mutation of [
      'issueSetField',
      'issueTransition',
      'issueAssign',
      'issueCommentAdd',
      'issueCommentEdit',
      'worklogAdd',
      'worklogEdit',
    ] as const)
      expect(PLUGIN_MUTATIONS[mutation]).toBe(true);
  });
});
