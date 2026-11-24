// The issues a chat tags as the Assistant's prompt sees them, gathered in
// main from local data (the worker has no database). Trimmed for a small
// model's context. Which parts go in is the conversation's context chips,
// narrowed by the skill's reads. A rule chat's rule and its runs, likewise.

import type { ContextPart } from '../../shared/conversations';
import type { Rule } from '../../shared/rules/model';
import type { RuleRunEntry, RunLogEntry } from '../../shared/rules/run';
import type { Queries } from '../data/queries';
import type { ChatTags } from './prompts';
import type { IssueContext } from './protocol';

const DESCRIPTION_MAX = 4000;
const COMMENT_MAX = 800;
const COMMENTS = 6;
const FIELD_MAX = 3000;
const EPIC_MAX = 1500;

/** Cuts `text` to `max` characters, saying so. */
export function trimText(text: string, max: number) {
  const clean = text.trim();
  return clean.length <= max ? clean : `${clean.slice(0, max)}\n… (cut)`;
}

/**
 * The issue's fields, and of `parts` its description (`issue`), latest
 * comments, rich-text fields and epic; null when the app doesn't hold it.
 */
export function gatherIssueContext(
  queries: Pick<Queries, 'issueDetails' | 'issueRichFields'>,
  key: string,
  parts: ContextPart[] = ['issue', 'comments'],
): IssueContext | null {
  const details = queries.issueDetails({ key }).data;
  if (!details) return null;
  const { issue } = details;
  const parent = issue.parent ?? issue.epic;
  const context: IssueContext = {
    key: issue.key,
    summary: issue.summary,
    type: issue.type,
    status: issue.status.name,
    parent: parent ? `${parent.key} ${parent.summary}` : undefined,
    labels: details.labels,
    components: details.components,
    description: parts.includes('issue')
      ? trimText(details.description ?? '', DESCRIPTION_MAX)
      : '',
    comments: parts.includes('comments')
      ? details.comments
          .filter((comment) => comment.body.trim())
          .slice(-COMMENTS)
          .map((comment) => ({
            author: comment.author?.name ?? 'Someone',
            at: comment.createdAt,
            body: trimText(comment.body, COMMENT_MAX),
          }))
      : [],
    fields: parts.includes('fields')
      ? queries
          .issueRichFields({ key })
          .data.filter((field) => field.text?.trim())
          .map((field) => ({
            name: field.name,
            text: trimText(field.text ?? '', FIELD_MAX),
          }))
      : [],
  };
  if (parts.includes('epic') && parent) {
    const epic = queries.issueDetails({ key: parent.key }).data;
    context.epic = {
      key: parent.key,
      summary: epic?.issue.summary ?? parent.summary,
      description: trimText(epic?.description ?? '', EPIC_MAX),
    };
  }
  return context;
}

/** Tagged issues the prompt holds in full; earlier ones are named only. */
export const TAGS_MAX = 8;

/**
 * The issues a chat tags, as its prompt gives them: the newest named
 * `TAGS_MAX` (the target always among them), each gathered as an issue's
 * context; those Relay doesn't hold, and those left out, by key.
 */
export function gatherTags(
  queries: Pick<Queries, 'issueDetails' | 'issueRichFields'>,
  tags: readonly string[],
  target: string | null,
  parts: ContextPart[] = ['issue', 'comments'],
): ChatTags {
  const newest = tags.slice(-TAGS_MAX);
  const kept =
    target && !newest.includes(target) ? [target, ...newest.slice(1)] : newest;
  const issues: IssueContext[] = [];
  const missing: string[] = [];
  for (const key of tags.filter((tag) => kept.includes(tag))) {
    const issue = gatherIssueContext(queries, key, parts);
    if (issue) issues.push(issue);
    else missing.push(key);
  }
  return {
    issues,
    missing,
    leftOut: tags.filter((tag) => !kept.includes(tag)),
    target,
  };
}

/** Runs the rule matched in, and runs of every rule, the prompt lists. */
const RULE_RUNS = 8;
const LATEST_RUNS = 8;

/** A rule chat's rule as the prompt sees it (docs/assistant.md › Conversations). */
export interface RuleContext {
  rule: Rule;
  /** Its place in the list, from 1, and how many there are. */
  position: number;
  count: number;
  /** The newest applied runs it matched in. */
  runs: RuleRunEntry[];
  /** The newest runs of every rule: when the engine last looked. */
  latest: RunLogEntry[];
}

/** The rule and its recent runs; null when it's gone. */
export function gatherRuleContext(
  queries: Pick<Queries, 'rules' | 'ruleRuns'>,
  id: string,
): RuleContext | null {
  const data = queries.rules({}).data;
  const at = data.rules.findIndex((entry) => entry.rule.id === id);
  if (at < 0) return null;
  return {
    rule: data.rules[at].rule,
    position: at + 1,
    count: data.rules.length,
    runs: queries.ruleRuns({ id, limit: RULE_RUNS }).data.items,
    latest: data.runs.slice(0, LATEST_RUNS),
  };
}
