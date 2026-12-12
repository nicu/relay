// A thread entry as drawn: who, what, when and its body, for a comment, a
// change or the Assistant's work on a field.

import type { ReactNode } from 'react';
import type { InboxEvent } from '../../shared/data/inbox';
import type { Face, IssueComment } from '../../shared/data/models';
import type { FieldAssistantEvent } from '../../shared/field-suggestions';
import { formatAge } from '../../shared/format';
import {
  commentIdOf as eventCommentId,
  eventActor,
  eventText,
  type TextChange,
} from '../../shared/inbox-text';
import { isEdited } from '../../shared/issue-thread';
import { plainMarkdown } from '../../shared/markdown';
import type { RichNode } from '../../shared/rich-text';
import { diffWords, lineCount, type DiffRun } from '../../shared/text-diff';
import { type RenderAttachment, richBlocks, type ProseBlock } from './prose';

/** A stored comment (Comments), or a change from Jira's history or Inbox. */
export type ActivityEntry =
  | {
      kind: 'comment';
      comment: IssueComment;
      /** Written by the user: "You". */
      mine?: boolean;
      /** Draws a file the comment embeds. */
      renderAttachment?: (name: string, block: boolean) => ReactNode;
      /** An embedded image's address, for the editor (`richImageOf`). */
      imageOf?: (adf: RichNode) => string | null;
    }
  | {
      kind: 'event';
      event: InboxEvent;
      issueType?: string;
      /**
       * The stored comment a comment event is about: its body is drawn as on
       * Comments (Markdown, files, edited) instead of the event's plain text.
       */
      comment?: IssueComment;
      renderAttachment?: (name: string, block: boolean) => ReactNode;
    }
  | {
      /** The Assistant's work on a field: it suggested text, or you accepted it. */
      kind: 'assistant';
      event: FieldAssistantEvent;
      /** The user, for "You accepted …". */
      me?: Face;
      /** Shows the waiting suggestion in its field. */
      onShow?: () => void;
    };

/** The comment an entry is about, if any (an event's id is `c:<comment id>`). */
export function commentIdOf(entry: ActivityEntry) {
  switch (entry.kind) {
    case 'comment':
      return entry.comment.id;
    case 'event':
      return eventCommentId(entry.event);
    default:
      return null;
  }
}

/** A text field's change: the count beside it, and its text. */
export interface TextChangeView {
  count: { added?: number; removed?: number; unit?: 'line' };
  body: ThreadEntryBody;
}

/**
 * A text field's change as drawn: set from empty counts and shows the new
 * text's lines; cleared, the old text's, struck through; changed, the words
 * added and removed, marked inline. Always the whole text.
 */
export function textChangeView(change: TextChange): TextChangeView {
  if (change.how === 'set') {
    return {
      count: { added: lineCount(change.to), unit: 'line' },
      body: { kind: 'text', text: change.to },
    };
  }
  if (change.how === 'cleared') {
    return {
      count: { removed: lineCount(change.from), unit: 'line' },
      body: { kind: 'diff', runs: [{ text: change.from, op: 'del' }] },
    };
  }
  const diff = diffWords(change.from, change.to);
  return {
    count: { added: diff.added, removed: diff.removed },
    body: { kind: 'diff', runs: diff.runs },
  };
}

type OpenUrl = (url: string) => void;

const commentBody = (
  comment: IssueComment,
  renderAttachment: ((name: string, block: boolean) => ReactNode) | undefined,
  onOpenUrl: OpenUrl,
) =>
  ({
    kind: 'markdown',
    text: comment.body,
    blocks: richBlocks(comment.adf, comment.body),
    onOpenUrl,
    renderAttachment,
  }) as const;

const commentWords = new WeakMap<IssueComment, string>();

/**
 * A comment row's words as drawn (who, "commented", the body as plain text),
 * for find in page: its rows out of sight are searched from this. The age is
 * left out, it changes; each body is made plain once.
 */
export function commentFindText(comment: IssueComment, mine?: boolean) {
  let body = commentWords.get(comment);
  if (body === undefined) {
    body = plainMarkdown(comment.body);
    commentWords.set(comment, body);
  }
  const actor = mine ? 'You' : (comment.author?.name ?? 'Someone');
  return `${actor} commented ${body}`;
}

/** A stored comment's row. */
export function commentEntryView(
  entry: Extract<ActivityEntry, { kind: 'comment' }>,
  now: number,
  onOpenUrl: OpenUrl,
) {
  const { comment } = entry;
  return {
    actor: entry.mine ? 'You' : (comment.author?.name ?? 'Someone'),
    avatarName: comment.author?.name,
    avatarUrl: comment.author?.avatarUrl,
    text: 'commented',
    time: formatAge(comment.createdAt, now),
    edited: isEdited(comment),
    body: commentBody(comment, entry.renderAttachment, onOpenUrl),
    menuLabel: 'Comment options',
  };
}

/** A change's row: a prose field's diff, its comment's body, or its text. */
export function eventEntryView(
  entry: Extract<ActivityEntry, { kind: 'event' }>,
  textChange: (TextChange & TextChangeView) | null,
  now: number,
  onOpenUrl: OpenUrl,
) {
  const { comment, event } = entry;
  const plain = event.body
    ? ({ kind: 'text', text: event.body } as const)
    : undefined;
  return {
    actor: eventActor(event),
    avatarName: event.actor?.name,
    avatarUrl: event.actor?.avatarUrl,
    text: textChange?.text ?? eventText(event, entry.issueType),
    time: formatAge(event.at, now),
    edited: comment && isEdited(comment),
    count: textChange?.count,
    body:
      textChange?.body ??
      (comment
        ? commentBody(comment, entry.renderAttachment, onOpenUrl)
        : plain),
    menuLabel: comment ? 'Comment options' : 'Event options',
  };
}

/** "You accepted …": the Assistant's text taken into a field. */
export const acceptedEntryView = (fieldName: string, me: Face | undefined) => ({
  actor: 'You',
  avatarName: me?.name,
  avatarUrl: me?.avatarUrl,
  text: `accepted ${fieldName} from Assistant`,
  menuLabel: 'Event options',
});

/**
 * What the entry quotes: a stored comment's rich text (its ADF, else its
 * Markdown), plain text, or a field's text with its word diff.
 */
export type ThreadEntryBody =
  | {
      kind: 'markdown';
      text: string;
      /** The comment as drawn (from its ADF, when it was stored). */
      blocks: ProseBlock[];
      onOpenUrl: (url: string) => void;
      /** Draws a file the comment embeds. */
      renderAttachment?: RenderAttachment;
    }
  | { kind: 'text'; text: string }
  | { kind: 'diff'; runs: DiffRun[] };
