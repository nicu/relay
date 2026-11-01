// The Assistant page's context column: what it lists about the open chat.

import type { ConversationScope } from '../../shared/conversations';
import type { Issue, IssueRef } from '../../shared/data/models';
import type { IssueDetails } from '../../shared/data/queries';
import { formatAge } from '../../shared/format';
import { ruleSentence } from '../../shared/rules/text';
import type { Rule } from '../../shared/rules/model';
import { epicView, statusKind } from '../../shared/workflow';
import type {
  ContextIssueView,
  ContextRuleView,
  ContextScopeView,
} from '../presenters/AssistantContextPresenter';
import type { RelatedView } from '../presenters/IssueRailPresenter';
import {
  newChatScope,
  scopeEpic,
  weekApplies,
  type NewChatAbout,
} from './assistantPageShape';
import { scopeLabel } from './assistantShape';
import { issueTypeView } from './issueShape';

/** Recently open issues the new chat's context lists. */
export const RECENT_MAX = 5;
/** Mentioned issues the context lists; the rest are counted. */
export const MENTIONED_MAX = 50;

/** An issue as a context row draws it (Mentioned, Recently open). */
export const relatedOf = (issue: Issue): RelatedView => ({
  key: issue.key,
  summary: issue.summary,
  status: statusKind(issue.status),
  type: issueTypeView(issue.type),
  relation: '',
});

/** What the toolbar's Open opens for a general chat's scope, if anything. */
export type ScopeTarget =
  | { kind: 'issue'; key: string }
  | { kind: 'myWork' }
  | { kind: 'rule'; id: string };

export function scopeTarget(
  scope: ConversationScope | undefined,
): ScopeTarget | undefined {
  switch (scope?.kind) {
    case 'epic':
      return { kind: 'issue', key: scope.key };
    case 'issues':
      return scope.keys.length === 1
        ? { kind: 'issue', key: scope.keys[0] }
        : undefined;
    case 'myWork':
      return { kind: 'myWork' };
    case 'rule':
      return { kind: 'rule', id: scope.id };
    default:
      return undefined;
  }
}

/** The issue card's lines. */
export const contextIssue = ({
  issue,
  assignee,
  fixVersions,
}: IssueDetails): ContextIssueView => ({
  status: statusKind(issue.status),
  statusName: issue.status.name,
  summary: issue.summary,
  assignee,
  fixVersions,
});

/** The rule card's lines. */
export const contextRule = (
  rule: Rule,
  lastRunAt: number | undefined,
  now: number,
): ContextRuleView => ({
  name: rule.name,
  tokens: ruleSentence(rule),
  enabled: rule.enabled,
  state: rule.enabled ? 'On' : 'Off',
  lastMatched:
    lastRunAt !== undefined
      ? `Last matched · ${formatAge(lastRunAt, now)}`
      : 'No match in the runs kept',
});

/** Each key an answer names; one Relay doesn't hold yet is its key alone. */
export const mentionedRows = (
  keys: readonly string[],
  found: ReadonlyMap<string, IssueDetails>,
) =>
  keys.map((key): RelatedView => {
    const issue = found.get(key)?.issue;
    return issue ? relatedOf(issue) : { key, summary: '', relation: '' };
  });

/** The epics of what a chat mentions, the scope's own first. */
export function mentionedEpics(
  scope: ConversationScope | undefined,
  found: ReadonlyMap<string, IssueDetails>,
) {
  const byKey = new Map<string, IssueRef>();
  const own = scopeEpic(scope);
  if (own) byKey.set(own, { key: own, summary: '' });
  for (const details of found.values()) {
    const epic = details.issue.epic;
    if (epic && !byKey.has(epic.key)) byKey.set(epic.key, epic);
  }
  return [...byKey.values()];
}

/** Epics as rows, each with how far along it is ("—" while unknown). */
export const epicProgressRows = (
  epics: readonly IssueRef[],
  progress: ReadonlyMap<string, { done: number; total: number }>,
) =>
  epics.map((epic) => {
    const done = progress.get(epic.key);
    return {
      key: epic.key,
      ...epicView(epic),
      progress:
        done && done.total > 0 ? `${Math.round(done.done * 100)}%` : '—',
    };
  });

/** A new chat's toolbar: what `#` picked; nothing picked: My work. */
export function newChatContextScope(
  about: NewChatAbout,
  week: boolean,
): ContextScopeView {
  if (about.kind === 'myWork') return { label: 'nothing picked yet' };
  return {
    label: scopeLabel(newChatScope(about, week && weekApplies(about))),
    isKey: about.kind === 'issue',
  };
}

/** A row picked as `#` would: the chat is about it. */
export const aboutOfRow = (item: RelatedView): NewChatAbout => ({
  kind: item.type?.kind === 'epic' ? 'epic' : 'issue',
  key: item.key,
});
