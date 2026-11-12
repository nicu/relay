// Whether each proposed operation is allowed in its context: a kind the
// proposer may use, issues in scope, a project the user follows, a field
// and value the app can set. Pure, so main, MCP and tests decide the same
// way. Text from outside (an email, a chat) can only ever produce what
// passes here, and even that waits for the user.

import { isIssueKey } from '../issue-key';
import { isDraftIssueKey } from '../new-issue';
import type { ChangeOp, ChangeOpKind, RejectedOp } from './model';

/** What a proposer may touch. */
export interface ChangeScope {
  /** Kinds it may propose. */
  kinds: readonly ChangeOpKind[];
  /**
   * Issues it may change (comment on, set, link): keys, upper case. Every
   * other issue is out of scope, stored or not.
   */
  issues: ReadonlySet<string>;
  /** Projects it may make drafts in: keys, upper case. */
  projects: ReadonlySet<string>;
}

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

const KIND_WORDS: Record<ChangeOpKind, string> = {
  createIssue: 'Making issues',
  comment: 'Comments',
  setField: 'Field changes',
  link: 'Links',
  addKnowledge: 'Notes in product knowledge',
  addDecision: 'Decisions',
};

/** Why a field's value can't be set; null when it can. */
function valueProblem(op: Extract<ChangeOp, { kind: 'setField' }>) {
  const { field, value } = op;
  const list = Array.isArray(value);
  switch (field) {
    case 'duedate':
    case 'startDate':
      if (value === null) return null;
      return typeof value === 'string' &&
        ISO_DAY.test(value) &&
        !Number.isNaN(Date.parse(value))
        ? null
        : `${field === 'duedate' ? 'A due date' : 'A start date'} is a day as YYYY-MM-DD.`;
    case 'points':
      if (value === null) return null;
      return Number(value) >= 0 && !list && value !== ''
        ? null
        : 'Story points are a number.';
    case 'labels':
    case 'fixVersions':
      return value === null || list || typeof value === 'string'
        ? null
        : `${field === 'labels' ? 'Labels' : 'Fix versions'} are a list.`;
    case 'summary':
    case 'status':
      return typeof value === 'string' && value.trim()
        ? null
        : `${field === 'status' ? 'A status' : 'A title'} can't be empty.`;
    case 'epic':
      return value === null ||
        (typeof value === 'string' && isIssueKey(value.trim().toUpperCase()))
        ? null
        : 'An epic is given by its key (PAY-12).';
    case 'priority':
      return value === null || (typeof value === 'string' && value.trim())
        ? null
        : 'A priority is a name.';
  }
}

/** The issues an operation touches. */
export function opIssues(op: ChangeOp): string[] {
  switch (op.kind) {
    case 'comment':
    case 'setField':
      return [op.issueKey];
    case 'link':
      return [op.issueKey, op.otherKey];
    case 'createIssue':
      return op.epicKey ? [op.epicKey] : [];
    case 'addKnowledge':
      return [];
    case 'addDecision':
      // Its epic comes from the issue it was made on; only an epic named
      // alone is a target of its own.
      return op.issueKey ? [op.issueKey] : op.epicKey ? [op.epicKey] : [];
  }
}

/** One operation's problem in `scope`; null when it may be proposed. */
export function opProblem(op: ChangeOp, scope: ChangeScope): string | null {
  if (!scope.kinds.includes(op.kind)) {
    return `${KIND_WORDS[op.kind]} can't be proposed here.`;
  }
  for (const key of opIssues(op)) {
    if (!isIssueKey(key) && !isDraftIssueKey(key)) {
      return `${key} isn't an issue key.`;
    }
    if (!scope.issues.has(key)) return `${key} isn't in scope.`;
  }
  switch (op.kind) {
    case 'createIssue':
      return scope.projects.has(op.projectKey)
        ? null
        : `${op.projectKey} isn't a project you follow.`;
    case 'link':
      return op.issueKey === op.otherKey
        ? 'An issue can’t be linked to itself.'
        : null;
    case 'setField':
      return valueProblem(op);
    case 'addDecision':
      if (!op.epicKey) return `${op.issueKey ?? 'Its issue'} is in no epic.`;
      return isIssueKey(op.epicKey) ? null : `${op.epicKey} isn't an epic.`;
    default:
      return null;
  }
}

/** What makes two operations the same: kind, target and content. */
const sameness = (op: ChangeOp) => {
  const { id: _id, evidence: _evidence, why: _why, ...rest } = op;
  return JSON.stringify(rest);
};

/**
 * The operations allowed in `scope`, in order, the same one proposed twice
 * kept once; the rest rejected with why.
 */
export function checkOps(
  ops: readonly ChangeOp[],
  scope: ChangeScope,
): { ops: ChangeOp[]; rejected: RejectedOp[] } {
  const kept: ChangeOp[] = [];
  const rejected: RejectedOp[] = [];
  const seen = new Set<string>();
  for (const op of ops) {
    const problem = opProblem(op, scope);
    if (problem) {
      rejected.push({ op, reason: problem });
      continue;
    }
    const same = sameness(op);
    if (seen.has(same)) continue;
    seen.add(same);
    kept.push(op);
  }
  return { ops: kept, rejected };
}
