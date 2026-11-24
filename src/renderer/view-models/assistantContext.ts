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
import { epicView, statusView } from '../../shared/workflow';
import type { RuleToken as RuleTokenView } from '../../shared/rules/text';
import type { RelatedView } from './issueRail';
import { issueLabelsView, type IssueLabelsView } from './issuePanel';
import { relatedView } from './issueRow';

/** What the context column is about, as its toolbar row says it. */
export interface ContextScopeView {
  /** `PAY-12`, `My work · This week`, `nothing picked yet`. */
  label: string;
  /** An issue key: drawn mono. */
  isKey?: boolean;
}

/** The issue an issue chat is about: its title and its chips, as its panel draws them. */
export interface ContextIssueView {
  summary: string;
  labels: IssueLabelsView;
}

/** A rule chat's rule (the Rules page's ✦ Assistant): as its row reads it. */
export interface ContextRuleView {
  name: string;
  tokens: RuleTokenView[];
  enabled: boolean;
  /** `On` or `Off`. */
  state: string;
  /** "Last matched 2h ago", or that it hasn't in the runs kept. */
  lastMatched: string;
}

/** Recently open issues the new chat's context lists. */
export const RECENT_MAX = 5;
/** Mentioned issues the context lists; the rest are counted. */
export const MENTIONED_MAX = 50;

/** An issue as a context row draws it (Mentioned, Recently open). */
export const relatedOf = (issue: Issue): RelatedView => ({
  ...relatedView(issue),
  relation: '',
});

/** The issue card: its title, then status, assignee and fix versions as chips. */
export const contextIssue = ({
  issue,
  assignee,
  fixVersions,
}: IssueDetails): ContextIssueView => ({
  summary: issue.summary,
  labels: issueLabelsView({
    status: statusView(issue.status),
    assignee: assignee && { ...assignee, isMe: false },
    fixVersions,
  }),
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

/** A new chat's toolbar: its scope (My work, This week; a project). */
export const newChatContextScope = (
  about: NewChatAbout,
  week: boolean,
): ContextScopeView => ({ label: scopeLabel(newChatScope(about, week)) });
