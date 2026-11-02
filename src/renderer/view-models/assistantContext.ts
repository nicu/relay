// The Assistant page's context column: what it lists about the open chat.

import {
  newChatScope,
  scopeLabel,
  type NewChatAbout,
} from '../../shared/conversations';
import type { Issue, IssueRef } from '../../shared/data/models';
import type { IssueDetails } from '../../shared/data/queries';
import { donePercent } from '../../shared/epic-page';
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
import { issueTypeView } from './issueRow';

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
      progress: done && done.total > 0 ? donePercent(done.done) : '—',
    };
  });

/** A new chat's toolbar: what `#` picked; nothing picked: My work. */
export function newChatContextScope(
  about: NewChatAbout,
  week: boolean,
): ContextScopeView {
  if (about.kind === 'myWork') return { label: 'nothing picked yet' };
  return {
    label: scopeLabel(newChatScope(about, week)),
    isKey: about.kind === 'issue',
  };
}

/** A row picked as `#` would: the chat is about it. */
export const aboutOfRow = (item: RelatedView): NewChatAbout => ({
  kind: item.type?.kind === 'epic' ? 'epic' : 'issue',
  key: item.key,
});
