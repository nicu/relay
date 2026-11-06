// Backlinks (docs/plans/notion-obsidian.md § 1): the stored places whose
// text names an issue's key, as Obsidian lists a note's backlinks. Nothing
// inferred: a place counts only when its text holds the key as written.
// Main finds them at ingest (`issue_mentions`, db/mentions.ts); the
// `issueMentions` query, MCP's `get_mentions`, the `mentioned:` search
// operator and the issue rail's Mentioned in read them.

import type { ExcerptRun, IssueLinkType, IssueSummary } from './data/models';
import { excerptOf } from './excerpt';
import { ISSUE_KEY_SOURCE, ISSUE_KEY_START } from './issue-key';
import { isBlocksType, relationChoices } from './issue-relations';

/** Where a mention is: another issue's description, a comment, a rich-text field; a commit. */
export type MentionSource = 'description' | 'comment' | 'field' | 'commit';

/** One stored place that names an issue's key. */
export interface IssueMention {
  /** The key it names (the issue asked about). */
  key: string;
  source: MentionSource;
  /**
   * Which one within its source: the comment's id, the field's id, the
   * commit's `repo@sha`; '' for a description.
   */
  sourceId: string;
  /** The issue whose text it is; none for a commit. */
  issue?: IssueSummary;
  /** What the place is called: `Description`, `Comment by Ana Pop`, the field's name, the commit's subject. */
  label: string;
  /** A few words around the key, the key marked (`hit`). */
  excerpt: ExcerptRun[];
  /** When it was written, where known (a comment, a commit). */
  at?: number;
  /**
   * Its issue has a Jira link to this one (or is its parent, epic or
   * subtask); a commit has nothing to link and counts as linked.
   */
  linked: boolean;
  /** A commit's repository and sha, to open it. */
  commit?: { repo: string; sha: string };
}

/** A key found in text, and where it first is. */
export interface KeyMention {
  key: string;
  offset: number;
}

const KEY_IN_TEXT = new RegExp(
  String.raw`${ISSUE_KEY_START}${ISSUE_KEY_SOURCE}\b`,
  'g',
);

/**
 * The Jira keys `text` names, each once with where it first is, in order;
 * never `self` (an issue naming itself isn't a backlink).
 */
export function keyMentions(text: string, self?: string): KeyMention[] {
  const found = new Map<string, number>();
  for (const match of text.matchAll(KEY_IN_TEXT)) {
    const key = match[0];
    if (key !== self && !found.has(key)) found.set(key, match.index);
  }
  return [...found].map(([key, offset]) => ({ key, offset }));
}

/** A few words of `text` around `key`, the key marked. */
export function mentionExcerpt(text: string, key: string): ExcerptRun[] {
  return excerptOf(text, [key.toLowerCase()]) ?? [{ text: key, hit: true }];
}

/**
 * How Link links a mentioning issue when no type is asked for: Relates
 * ("relates to" both ways), else the first type that isn't Blocks.
 */
export function defaultMentionLink(types: readonly IssueLinkType[]) {
  const choices = relationChoices(types);
  return (
    choices.find((choice) => /^relates$/i.test(choice.type.name)) ??
    choices.find((choice) => /relates to/i.test(choice.label)) ??
    choices.find((choice) => !isBlocksType(choice.type)) ??
    choices[0]
  );
}

/** The issues that mention one and have no link to it yet, each once, in order. */
export function unlinkedMentioners(
  mentions: readonly IssueMention[],
): IssueSummary[] {
  const seen = new Set<string>();
  return mentions.flatMap((mention) => {
    const issue = mention.issue;
    if (!issue || mention.linked || seen.has(issue.key)) return [];
    seen.add(issue.key);
    return [issue];
  });
}
