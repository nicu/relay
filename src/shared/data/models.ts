// Renderer-facing entity types. Main maps Jira DTOs and SQLite rows into these;
// Jira-specific shapes (ADF, field ids) never reach this file.

import type { TimerOrigin } from '../timers';
import type { SyncMarkers } from './outbox';
import type { DraftEvidence } from '../timesheet';

/** Someone in Jira: an assignee, a reporter, an author, an actor. */
export interface Person {
  id: string;
  name: string;
  avatarUrl?: string;
}

/** What draws someone: a name and a picture, no identity needed. */
export type Face = Pick<Person, 'name' | 'avatarUrl'>;

/** Someone on an issue, as its page and an epic's rows show them. */
export interface IssuePerson extends Person {
  isMe: boolean;
}

export type StatusCategory = 'new' | 'indeterminate' | 'done';

export interface IssueStatus {
  id: string;
  name: string;
  category: StatusCategory;
}

/**
 * How the move dialog asks for a field a transition's screen has: a line of
 * text, a paragraph (rich text in Jira), a number, a date, one or several of
 * its options, the move's comment; `other`: one the app can't fill (a
 * person, a cascade), so the move is made in Jira.
 */
export type MoveFieldKind =
  | 'text'
  | 'paragraph'
  | 'number'
  | 'date'
  | 'option'
  | 'options'
  | 'comment'
  | 'other';

/** A field a move's screen asks for. */
export interface MoveField {
  id: string;
  name: string;
  kind: MoveFieldKind;
  /** The values an `option` / `options` field takes. */
  options?: { id: string; name: string }[];
}

/**
 * What a move asks for before Jira makes it (its transition's screen): the
 * required fields the issue has no value for, and whether it takes a
 * worklog (`required`: Jira won't move it without one).
 */
export interface MoveAsks {
  fields: MoveField[];
  worklog: 'required' | 'optional' | null;
}

/**
 * How a move went: made (`moved`, on its way to Jira), no longer offered by
 * the workflow (`gone`), or waiting for what its screen wants (`asks`).
 */
export type MoveOutcome =
  /** `via`: the statuses walked through on its route, when it took one. */
  | { state: 'moved'; via?: IssueStatus[] }
  | { state: 'gone' }
  | { state: 'asks'; to: IssueStatus; asks: MoveAsks; missing: string[] };

/**
 * What publishing a draft came to (`issues.publishDraft`): in Jira under its
 * key; waiting to reach Jira under its `NEW-` key (offline, signed out, or
 * Jira not answering yet), which becomes Jira's once it does; or refused,
 * still the draft it was, with Jira's reason.
 */
export type DraftPublishOutcome =
  | { state: 'published' | 'queued'; key: string }
  | { state: 'failed'; key: string; error: string };

/** A field's value for a move, as typed or picked (`options`: their ids). */
export interface MoveFieldValue {
  id: string;
  kind: MoveFieldKind;
  value: string | string[];
}

/** Time logged with a move, in the move's own request. */
export interface MoveWorklog {
  startedAt: number;
  seconds: number;
  comment?: string;
}

/** A reference to another issue (a subtask's parent, a story's epic). */
export interface IssueRef {
  key: string;
  summary: string;
}

/** What names an issue with its state, wherever one is shown. */
export interface IssueSummary extends IssueRef {
  status: IssueStatus;
  /** Issue type name: Story, Bug, Task, Sub-task, ... */
  type: string;
  /** The epic this issue rolls up to, when Jira reports one. */
  epic?: IssueRef;
}

export interface Issue extends IssueSummary {
  id: string;
  projectKey: string;
  /** Set for subtasks: the issue they belong to. */
  parent?: IssueRef;
  assigneeId?: string;
  /**
   * Who has it, by name and face, where its list reads them (a project's
   * page, for its people filter; an epic's page reads its own).
   */
  assignee?: IssuePerson;
  /** Epoch milliseconds. */
  createdAt: number;
  updatedAt: number;
  /** Looked-up issues only: when it was found or last opened. */
  openedAt?: number;
  /**
   * Its status or assignee changed in the app and isn't in Jira yet, or was
   * refused: each field's markers (an entity's own are `SyncMarkers`).
   */
  pendingFields?: { status?: SyncMarkers; assignee?: SyncMarkers };
  /** What blocks it and isn't done, by key (its Blocks links, as last read). */
  blockedBy?: string[];
  /** What it blocks that isn't done, by key. */
  blocks?: string[];
  /** How many issue links it has. */
  links?: number;
  /** Its priority's name. */
  priority?: string;
  reporter?: Person;
  /** The due date (YYYY-MM-DD). */
  dueDate?: string;
  /**
   * Someone else changed it since the user last opened it in the app (an
   * Inbox event after `issue_seen`): a dot on its row.
   */
  changedSinceSeen?: boolean;
  /**
   * Jira's "Start date" (YYYY-MM-DD), where the site has the field and a
   * list reads it (`issueList`): a calendar draws it to the due date.
   */
  startDate?: string;
  /** Its open (else first) pull request (`#1493`), once its development was read. */
  pullRequest?: string;
  /** Its fix version names, where its list reads them (the Release filter). */
  fixVersions?: string[];
}

/** A run of an excerpt; `hit` marks the words the search matched. */
export interface ExcerptRun {
  text: string;
  hit?: boolean;
}

/** A local search result: the issue, and where it matched beyond its key and summary. */
export interface IssueSearchResult extends Issue {
  match?: {
    /**
     * `field`: a rich-text custom field, named by `name`; `activity`: what
     * the `from:` person did last (logged work, a change), with no comment.
     */
    field: 'description' | 'comments' | 'field' | 'activity';
    name?: string;
    /** A few words around the match, "…" where text was cut. */
    excerpt: ExcerptRun[];
  };
}

/**
 * Which stored comments to find (`comments`): who wrote them, who they
 * @-mention (a name, any word of it from its start, or `me`), where, since
 * when. All given must hold.
 */
export interface CommentFilter {
  author?: string;
  mentions?: string;
  /** An epic's key: comments on it and on its issues. */
  epic?: string;
  project?: string;
  /** Written at or after (epoch ms). */
  since?: number;
  limit?: number;
}

/** A stored comment found by `CommentFilter`, newest first. */
export interface FoundComment {
  issueKey: string;
  issueSummary: string;
  id: string;
  /** Who wrote it. */
  author?: { id: string; name: string };
  /** Who it @-mentions, in order, each once; not who wrote it. */
  mentions: { id: string; name: string }[];
  body: string;
  /** Epoch milliseconds. */
  createdAt: number;
  updatedAt: number;
}

export interface FoundComments {
  comments: FoundComment[];
  /** More matched than `limit`. */
  more: boolean;
}

/** A comment on an issue; body as Markdown. */
export interface IssueComment extends SyncMarkers {
  id: string;
  /**
   * The id it had before Jira's, when it was written here: a window may
   * still name it by that (an edit opened while it was being sent).
   */
  localId?: string;
  author?: Person;
  body: string;
  /** Jira's rich text (ADF), for the editor; absent until read again. */
  adf?: unknown;
  /** Epoch milliseconds. */
  createdAt: number;
  updatedAt: number;
}

/** A file attached to an issue. Its bytes stay in Jira until an image is viewed. */
export interface Attachment {
  id: string;
  filename: string;
  mimeType: string;
  /** Bytes. */
  size: number;
  author?: string;
  /** Epoch milliseconds. */
  createdAt: number;
}

/** Another issue this one relates to, for the issue page's Related list. */
export interface RelatedIssue
  extends
    Pick<IssueSummary, 'key' | 'summary' | 'status'>,
    Partial<Pick<IssueSummary, 'type'>>,
    SyncMarkers {
  /**
   * How it relates, as Jira words it from this issue's side: "Subtask",
   * "Parent", "Blocked by", "Blocks", "Relates to", "Clones"…
   */
  relation: string;
  /**
   * The issue link's id (Jira's, or `local:<uuid>` until Jira has it): set
   * on links, which can be removed; none on the parent and subtasks.
   */
  linkId?: string;
  /** A Blocks link: it blocks this issue (`by`), or this issue blocks it. */
  blocking?: 'by' | 'blocks';
}

/**
 * A kind of issue link on the site (Blocks, Relates, Duplicate…), with how
 * each side reads it: `inward` "is blocked by", `outward` "blocks".
 */
export interface IssueLinkType {
  name: string;
  inward: string;
  outward: string;
}

/** Which side of a link an issue is on: `inward` reads the inward words. */
export type LinkSide = 'inward' | 'outward';

/** A web link on an issue: attached in Jira, or added in the app. */
export interface IssueWebLink {
  /** Stable: `jira:<remote link id>`, `local:<uuid>`. */
  id: string;
  url: string;
  title: string;
  /** The URL's host without `www.` (figma.com, slack.com…). */
  host: string;
  source: 'jira' | 'local';
}

/** Jira's Development panel: branches, pull requests, commits and builds. */
export interface IssueDevelopment {
  branches: { name: string; url?: string; repo?: string }[];
  pullRequests: {
    id: string;
    title: string;
    url?: string;
    status: 'open' | 'merged' | 'declined' | 'draft';
    /** From reviewer states when Jira reports them. */
    review?: 'approved' | 'changes-requested' | 'pending';
    /** Epoch milliseconds. */
    updatedAt?: number;
  }[];
  commits: {
    count: number;
    /** `id` is the short sha; `at` epoch milliseconds. */
    latest?: { id: string; url?: string; at?: number };
  };
  /** Only when the integration reports builds/checks. */
  builds?: { passed: number; failed: number; total: number };
  /** When it was read from Jira (epoch ms). */
  syncedAt: number;
}

/** Anyone's time on one issue (its Worklogs tab). */
export interface IssueWorklog extends SyncMarkers {
  id: string;
  author?: Person;
  /** Epoch milliseconds. */
  startedAt: number;
  seconds: number;
  /** Plain text. */
  comment?: string;
}

/**
 * Time a timesheet draft proposes (docs/plans/activity.md › Timesheet
 * generation): made from activity signals, local until the user accepts it.
 */
export interface WorklogDraft {
  id: string;
  issueKey: string;
  /** The issue's summary as stored; empty when it isn't. */
  issueSummary: string;
  issueType?: string;
  epic?: IssueRef;
  /** Epoch milliseconds. */
  startedAt: number;
  seconds: number;
  /** From an earlier working day: its own had no signals. */
  carried: boolean;
  /** Why: `3 commits, 1 comment`, `Carried from Mon 19 Oct`. */
  reason: string;
  /** The signals it was made from (a carried one's: its day's), with their weights. */
  evidence: DraftEvidence[];
  /** Moved or resized by the user: kept when generating again, and by Auto-fit Drafts. */
  pinned?: boolean;
  /**
   * A timer's entry (docs/plans/playbooks.md › Timers), not a draft: an
   * issue's time for the day, from when it was first started (`startedAt`)
   * for as long as it holds (`seconds`, a running one's up to the read).
   * Absent: a draft.
   */
  timer?: {
    /** The time it held when it last stopped (or was set), in seconds. */
    held: number;
    /** While it runs: since when, epoch ms; it grows with the clock. */
    runningSince: number | null;
    /** Where it was last started from, when known. */
    from?: TimerOrigin;
  };
}

/** Whether a calendar entry is a draft rather than logged time. */
export const isWorklogDraft = (
  entry: Worklog | WorklogDraft,
): entry is WorklogDraft => 'carried' in entry;

/** Time the user logged on an issue. */
export interface Worklog extends SyncMarkers {
  id: string;
  issueKey: string;
  issueSummary: string;
  /** The issue's type name, when the issue is stored locally. */
  issueType?: string;
  /** The issue's epic, for colour and the by-epic breakdown. */
  epic?: IssueRef;
  /** Epoch milliseconds. */
  startedAt: number;
  seconds: number;
  /** Plain text; Jira's rich text stops at the mapper. */
  comment?: string;
}

export type EditableField =
  | 'summary'
  | 'description'
  | 'labels'
  | 'duedate'
  | 'priority'
  | 'points'
  | 'epic'
  | 'sprint'
  | 'startDate'
  | 'reporter'
  | 'fixVersions';

/** What every read returns: the local data and when its topic last synced. */
export interface Snapshot<T> {
  data: T;
  syncedAt: number | null;
}
