// An issue's Comments, Activity and Worklogs tabs, and its composer: what
// they show and in what order, decided from the stored issue.

import { formatDuration } from './calendar';
import type { InboxEvent } from './data/inbox';
import type { IssueComment, IssueWorklog } from './data/models';
import type { FieldAssistantEvent } from './field-suggestions';
import { plural } from './format';
import { commentIdOf } from './inbox-text';
import { keyInText } from './new-issue';

/**
 * An issue's tabs; `files`: the work in progress or closed that changed the
 * same files as its commits (product knowledge).
 */
export type ThreadTab = 'comments' | 'activity' | 'worklogs' | 'files';

/** An Activity entry: a change from Jira's history, or the Assistant's work on a field. */
export type ActivityItem =
  | { kind: 'event'; event: InboxEvent }
  | { kind: 'assistant'; event: FieldAssistantEvent };

/** Entries a long Comments or Activity tab shows before "Show earlier". */
const RECENT = 50;

/** Jira's history (oldest first) and the Assistant's entries (newest first), merged oldest first. */
export function mergeActivity(
  history: InboxEvent[],
  assistant: FieldAssistantEvent[],
): ActivityItem[] {
  if (assistant.length === 0) {
    return history.map((event) => ({ kind: 'event', event }));
  }
  return [
    ...history.map((event): ActivityItem => ({ kind: 'event', event })),
    ...assistant.map((event): ActivityItem => ({ kind: 'assistant', event })),
  ].sort((a, b) => a.event.at - b.event.at);
}

/** The comment an event is about (`c:<comment id>`), if any. */
const commentOf = (event: InboxEvent | undefined) =>
  event && (event.type === 'comment' || event.type === 'mention')
    ? commentIdOf(event)
    : null;

/** What the panel opens at: the comment or the change that put it in Inbox. */
export function threadFocus(event: InboxEvent | undefined) {
  const comment = commentOf(event);
  return { comment, change: event && !comment ? event.id : null };
}

/**
 * The tab it opens on: where its focus is, else `start`, else the one last
 * chosen on this issue (`remembered`), else Comments.
 */
export function openingTab(
  focus: ReturnType<typeof threadFocus>,
  start?: ThreadTab,
  remembered?: ThreadTab,
): ThreadTab {
  if (focus.change) return 'activity';
  return focus.comment ? 'comments' : (start ?? remembered ?? 'comments');
}

/** How many issues' last tab are remembered. */
export const REMEMBERED_TABS = 200;

/**
 * The tabs last chosen, by issue, with `key`'s now `tab`: newest last, the
 * oldest forgotten past `max`.
 */
export function rememberTab(
  tabs: Readonly<Record<string, ThreadTab>>,
  key: string,
  tab: ThreadTab,
  max = REMEMBERED_TABS,
): Record<string, ThreadTab> {
  const entries = Object.entries(tabs).filter(([one]) => one !== key);
  entries.push([key, tab]);
  return Object.fromEntries(entries.slice(-max));
}

/** A comment counts as edited when it changed a minute or more after posting. */
const EDITED_AFTER = 60_000;

export const isEdited = (comment: IssueComment) =>
  comment.updatedAt - comment.createdAt >= EDITED_AFTER;

/** Someone else's comment, since you last saw the issue. */
export function commentIsNew(
  comment: IssueComment,
  seenAt: number | null,
  mine: boolean,
) {
  return seenAt !== null && !mine && comment.createdAt > seenAt;
}

/** Someone else's change, since you last saw the issue. */
export function eventIsNew(event: InboxEvent, seenAt: number | null) {
  return seenAt !== null && !event.self && event.at > seenAt;
}

/** An Activity entry to mark as new: never the Assistant's. */
export function activityIsNew(item: ActivityItem, seenAt: number | null) {
  return item.kind === 'event' && eventIsNew(item.event, seenAt);
}

/**
 * Where a long thread starts: the newest entries, reaching back to the
 * indexes in `keep` (the first new one, the one the item is about) so
 * they're shown.
 */
export function threadStart(
  length: number,
  showAll: boolean,
  ...keep: number[]
) {
  if (length <= RECENT || showAll) return 0;
  return Math.min(length - RECENT, ...keep.filter((index) => index >= 0));
}

/** The line that shows what `threadStart` left out. */
export function earlierLabel(hidden: number, noun: string) {
  return `Show ${plural(hidden, `earlier ${noun}`)}`;
}

/**
 * A thread's shown entries in the chosen order (newest first, as Jira does,
 * unless `oldestFirst`), the New line before the first new one.
 */
export function threadOrder<T, R>(
  entries: readonly T[],
  oldestFirst: boolean,
  isNew: (entry: T) => boolean,
  row: (entry: T, index: number) => R,
  newLine?: R,
): R[] {
  const inOrder = oldestFirst ? entries : [...entries].reverse();
  const rows = inOrder.map(row);
  if (newLine === undefined) return rows;
  // Newest first, the new ones are on top; oldest first, they end the list.
  const at = oldestFirst ? inOrder.findIndex(isNew) : 0;
  return at < 0 ? rows : [...rows.slice(0, at), newLine, ...rows.slice(at)];
}

/** `3h logged · 1h by you`; none with nothing logged. */
export function worklogSummary(
  worklogs: readonly IssueWorklog[],
  isMine: (worklog: IssueWorklog) => boolean,
) {
  if (worklogs.length === 0) return undefined;
  const total = worklogs.reduce((sum, w) => sum + w.seconds, 0);
  const yours = worklogs.filter(isMine).reduce((sum, w) => sum + w.seconds, 0);
  const byYou =
    yours && yours !== total ? ` · ${formatDuration(yours)} by you` : '';
  return `${formatDuration(total)} logged${byYou}`;
}

/** What the Worklogs tab says with none to list. */
export function noWorklogsText(logged: boolean) {
  return logged ? 'You haven’t logged time here.' : 'No time logged yet.';
}

/** Why an issue's text and thread aren't here. */
export function detailsMessage(error: string | undefined) {
  return error
    ? `Couldn’t load it from Jira: ${error}`
    : 'Loads from Jira once it’s reachable.';
}

const firstName = (name: string) => name.split(/\s+/)[0];

/** The last comment by someone other than you. */
export function lastByOther(
  comments: readonly IssueComment[],
  isMine: (comment: IssueComment) => boolean,
) {
  return [...comments].reverse().find((comment) => !isMine(comment));
}

/** Whom a reply goes to: "Ana", "your comment"; `author` gets mentioned. */
export function replyTarget(
  comment: IssueComment | undefined,
  mine: boolean,
): { to: string; author?: { id: string; name: string } } {
  if (mine) return { to: 'your comment' };
  return {
    to: comment?.author ? firstName(comment.author.name) : 'this comment',
    author: comment?.author,
  };
}

/**
 * The comment `comment.reply` answers: the one named, else the one Inbox
 * opened at, else the last one by someone else.
 */
export function replyComment(
  comments: readonly IssueComment[],
  wanted: string | null | undefined,
  isMine: (comment: IssueComment) => boolean,
) {
  return wanted
    ? comments.find((comment) => comment.id === wanted)
    : lastByOther(comments, isMine);
}

/** The composer's placeholder: whom it replies to, else what it's for. */
export function composerPlaceholder(
  issueKey: string,
  replying: string | undefined,
  /** Inbox's item: the last person to comment, as a reply goes to them. */
  lastAuthor: string | undefined,
) {
  if (replying) return `Replying to ${replying}…`;
  return lastAuthor
    ? `Reply to ${firstName(lastAuthor)}…`
    : `Comment on ${keyInText(issueKey)}…`;
}
