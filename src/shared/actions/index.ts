// One action vocabulary (docs/actions.md): a rule's Jira action, a
// playbook's step, a change set's op and a write tool are each an `Action`,
// `{ kind, ...params }`, run by one executor in main (`actions.run`,
// main/actions/). Parameters name explicit targets (issue keys, never "the
// selection"), and a value is one the target allows: the executor reads it
// against the issue and a refusal says which are allowed. No action takes
// raw JQL or a REST path.

import type { Effect } from '../access';

/** A status by id, or by name as the workflow calls it (`In Review`). */
export interface StatusName {
  id?: string;
  name?: string;
}

export type Action =
  /** Move along the issue's workflow; a status it has no move to is refused, naming those it has. */
  | { kind: 'move'; key: string; to: StatusName }
  /** `me`, or a person by account id; null unassigns. */
  | { kind: 'assign'; key: string; to: 'me' | { id: string } | null }
  /** Markdown. */
  | { kind: 'comment'; key: string; body: string }
  /** A field by its name or id, set to a value it takes (written as the field reads: `High`, `3`, `2026-12-01`; labels as a list). */
  | {
      kind: 'setField';
      key: string;
      field: string;
      value: string | string[] | number | null;
    }
  /** Adds a fix version by name, or the project's next unreleased one; keeps those it has. */
  | { kind: 'addToRelease'; key: string; version: string | 'next_unreleased' }
  /** A link between two issues, by Jira's link type name (`blocks`, `relates to`). */
  | { kind: 'link'; key: string; to: string; type: string }
  | {
      kind: 'logTime';
      key: string;
      seconds: number;
      /** When the work started (ms); now when left out. */
      startedAt?: number;
      comment?: string;
    }
  | { kind: 'startTimer'; key: string }
  | { kind: 'stopTimer'; key: string }
  /** A draft issue (`D-…`): it stays in Relay until published. */
  | {
      kind: 'createIssue';
      projectKey: string;
      /** The issue type's name; Task when the project has no such type. */
      type: string;
      summary: string;
      /** Markdown. */
      description?: string;
      epicKey?: string;
    }
  /** A skill of the Assistant on the issue: it drafts, the user posts. */
  | { kind: 'runSkill'; key: string; skillId: string }
  /** The issue in an outside AI app (`agents.open`). */
  | { kind: 'openIn'; key: string; target: string }
  /** A playbook's steps on the issue, as one run. */
  | { kind: 'runPlaybook'; key: string; playbookId: string }
  /** A decision on an epic, from the issue (and comment) it was made on, when known. */
  | { kind: 'addDecision'; key?: string; text: string; commentId?: string }
  /** A capture's files (a screenshot, a recording, a video) on the issue, from Relay's captures folder. */
  | { kind: 'attachCapture'; key: string; capture: string };

export type ActionKind = Action['kind'];

/** Each kind's effect (shared/access.ts): who may run it, and whether it asks first. */
export const ACTION_EFFECTS: Record<ActionKind, Effect> = {
  move: 'jira',
  assign: 'jira',
  comment: 'jira',
  setField: 'jira',
  addToRelease: 'jira',
  link: 'jira',
  logTime: 'jira',
  startTimer: 'local',
  stopTimer: 'local',
  createIssue: 'draft',
  runSkill: 'draft',
  openIn: 'external',
  // As much as its steps: the strongest is Jira's.
  runPlaybook: 'jira',
  addDecision: 'local',
  attachCapture: 'jira',
};

export const ACTION_KINDS = Object.keys(ACTION_EFFECTS) as ActionKind[];

export const isActionKind = (value: unknown): value is ActionKind =>
  typeof value === 'string' && value in ACTION_EFFECTS;

/** The issue an action is on; none for a new issue. */
export const actionKey = (action: Action): string | undefined =>
  'key' in action ? action.key : undefined;

const text = (value: unknown) =>
  typeof value === 'string' && value.trim().length > 0;

/**
 * What's wrong with an action's shape, in a sentence; null when it's
 * whole. What the target allows is the executor's to check.
 */
export function actionProblem(value: unknown): string | null {
  if (typeof value !== 'object' || value === null)
    return 'An action is an object.';
  const action = value as Record<string, unknown>;
  if (!isActionKind(action.kind)) {
    return `No action kind ${String(action.kind)}: one of ${ACTION_KINDS.join(', ')}.`;
  }
  const kind = action.kind;
  if (kind !== 'createIssue' && kind !== 'addDecision' && !text(action.key))
    return `${kind} names its issue by key.`;
  switch (kind) {
    case 'move': {
      const to = action.to as StatusName | undefined;
      return to && (text(to.id) || text(to.name))
        ? null
        : 'move names the status to move to.';
    }
    case 'assign':
      return action.to === null ||
        action.to === 'me' ||
        text((action.to as { id?: unknown } | undefined)?.id)
        ? null
        : 'assign names the person: "me", { id }, or null to unassign.';
    case 'comment':
      return text(action.body) ? null : 'comment has a body.';
    case 'setField':
      return text(action.field) ? null : 'setField names the field.';
    case 'addToRelease':
      return text(action.version) ? null : 'addToRelease names the version.';
    case 'link':
      return text(action.to) && text(action.type)
        ? null
        : 'link names the other issue and the link type.';
    case 'logTime':
      return typeof action.seconds === 'number' && action.seconds > 0
        ? null
        : 'logTime takes seconds, more than 0.';
    case 'createIssue':
      return text(action.projectKey) && text(action.summary)
        ? null
        : 'createIssue names its project and summary.';
    case 'runSkill':
      return text(action.skillId) ? null : 'runSkill names the skill.';
    case 'openIn':
      return text(action.target) ? null : 'openIn names the app.';
    case 'runPlaybook':
      return text(action.playbookId) ? null : 'runPlaybook names the playbook.';
    case 'addDecision':
      return text(action.text) ? null : 'addDecision has its text.';
    case 'attachCapture':
      return text(action.capture)
        ? null
        : 'attachCapture names the capture by id.';
    default:
      return null;
  }
}

/** An action in a few words: `Move PAY-1 to In Review`, `Comment on PAY-1`. */
export function actionLabel(action: Action): string {
  switch (action.kind) {
    case 'move':
      return `Move ${action.key} to ${action.to.name ?? 'its status'}`;
    case 'assign':
      return action.to === null
        ? `Unassign ${action.key}`
        : `Assign ${action.key}${action.to === 'me' ? ' to me' : ''}`;
    case 'comment':
      return `Comment on ${action.key}`;
    case 'setField':
      return `Set ${action.field} on ${action.key}`;
    case 'addToRelease':
      return action.version === 'next_unreleased'
        ? `Add ${action.key} to the next release`
        : `Add ${action.key} to ${action.version}`;
    case 'link':
      return `Link ${action.key} ${action.type} ${action.to}`;
    case 'logTime':
      return `Log time on ${action.key}`;
    case 'startTimer':
      return `Start a timer on ${action.key}`;
    case 'stopTimer':
      return `Stop the timer on ${action.key}`;
    case 'createIssue':
      return `New ${action.type} in ${action.projectKey}`;
    case 'runSkill':
      return `Run a skill on ${action.key}`;
    case 'openIn':
      return `Open ${action.key} in ${action.target}`;
    case 'runPlaybook':
      return `Run a playbook on ${action.key}`;
    case 'addDecision':
      return action.key
        ? `Record a decision from ${action.key}`
        : 'Record a decision';
    case 'attachCapture':
      return `Attach a capture to ${action.key}`;
  }
}
