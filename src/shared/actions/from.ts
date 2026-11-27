// The three older shapes, each read as an `Action` (docs/actions.md): a
// rule's Jira action on its issue, a playbook step on its issue, and a
// change set's op. Pure, so main runs them all through one executor.

import type { ChangeOp } from '../change-sets/model';
import type { PlaybookAction } from '../playbooks';
import type { Action as RuleAction } from '../rules/model';
import type { Action } from '.';

/** A rule's Jira action on `key`; none for a rule's own (Inbox, notify, the Assistant). */
export function ruleAction(action: RuleAction, key: string): Action | null {
  switch (action.do) {
    case 'transition':
      return action.to
        ? {
            kind: 'move',
            key,
            to: {
              ...(action.to.id ? { id: action.to.id } : {}),
              name: action.to.name,
            },
          }
        : null;
    case 'comment':
      return { kind: 'comment', key, body: action.text };
    case 'set_field':
      return {
        kind: 'setField',
        key,
        field: action.field,
        value: action.value,
      };
    case 'add_to_release':
      return { kind: 'addToRelease', key, version: action.version };
    case 'playbook':
      return action.playbookId
        ? { kind: 'runPlaybook', key, playbookId: action.playbookId }
        : null;
    default:
      return null;
  }
}

/**
 * A playbook step on `key`, a comment's `{key}` and `{summary}` filled by
 * `fill`; a move by the status picked for it (`statusId`), else its name.
 */
export function playbookAction(
  action: PlaybookAction,
  key: string,
  fill: (text: string) => string,
  statusId?: string,
): Action {
  switch (action.kind) {
    case 'move':
      return {
        kind: 'move',
        key,
        to: statusId ? { id: statusId } : { name: action.status },
      };
    case 'assignToMe':
      return { kind: 'assign', key, to: 'me' };
    case 'startTimer':
      return { kind: 'startTimer', key };
    case 'stopTimer':
      return { kind: 'stopTimer', key };
    case 'comment':
      return { kind: 'comment', key, body: fill(action.text) };
    case 'askAssistant':
      return { kind: 'runSkill', key, skillId: action.skillId };
    case 'openIn':
      return { kind: 'openIn', key, target: action.target };
    case 'playbook':
      return { kind: 'runPlaybook', key, playbookId: action.id };
  }
}

/** A change set's op. */
export function changeOpAction(op: ChangeOp): Action {
  switch (op.kind) {
    case 'createIssue':
      return {
        kind: 'createIssue',
        projectKey: op.projectKey,
        type: op.type,
        summary: op.summary,
        ...(op.description ? { description: op.description } : {}),
        ...(op.epicKey ? { epicKey: op.epicKey } : {}),
      };
    case 'comment':
      return { kind: 'comment', key: op.issueKey, body: op.body };
    case 'setField':
      return {
        kind: 'setField',
        key: op.issueKey,
        field: op.field,
        value: op.value,
      };
    case 'link':
      return { kind: 'link', key: op.issueKey, to: op.otherKey, type: op.type };
    case 'addDecision':
      return {
        kind: 'addDecision',
        ...(op.issueKey ? { key: op.issueKey } : {}),
        text: op.text,
        ...(op.commentId ? { commentId: op.commentId } : {}),
      };
    case 'attachCapture':
      return { kind: 'attachCapture', key: op.issueKey, capture: op.captureId };
  }
}
