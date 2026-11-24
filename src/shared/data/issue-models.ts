// What reads return about one issue or epic: entities joined for a page or a
// menu. The entities themselves are in models.ts; the registry that serves
// these is queries.ts.

import type { EpicProgress, EpicRelease } from '../epic';
import type { InboxEvent } from './inbox';
import type {
  Attachment,
  EditableField,
  Issue,
  IssueComment,
  IssueDevelopment,
  IssueLinkType,
  IssuePerson,
  IssueStatus,
  IssueWebLink,
  IssueWorklog,
  RelatedIssue,
} from './models';
import type { SyncMarkers } from './outbox';

export interface IssueDetails {
  issue: Issue;
  /** Markdown; null until fetched, '' when empty. */
  description: string | null;
  /** Oldest first; empty until fetched. */
  comments: IssueComment[];
  /** Oldest first; empty until fetched. Rich text refers to them by name. */
  attachments: Attachment[];
  /** Everyone's time on the issue, by start; empty until fetched. */
  worklogs: IssueWorklog[];
  /** Stored events (Keep history for), oldest first, with levels. */
  activity: InboxEvent[];
  /** When description and comments were last fetched. */
  detailsSyncedAt: number | null;
  /** The panel's labels besides status and epic. */
  assignee?: IssuePerson;
  priority?: string;
  /** The open sprint's name (active, else future); none: the backlog. */
  sprint?: string;
  reporter?: IssuePerson;
  /** Fix version names. */
  fixVersions: string[];
  labels: string[];
  /** Component names (the Assistant's repository mapping). */
  components: string[];
  /** Jira's "Start date" (YYYY-MM-DD), when the site has the field. */
  startDate?: string;
  /** The due date (YYYY-MM-DD): an epic's target. */
  dueDate?: string;
  /** Story points ("3 points") or original estimate ("2h"), as shown. */
  estimate?: string;
  /** Subtasks, parent, and Jira issue links ("Blocked by", "Relates to"…). */
  related: RelatedIssue[];
  /**
   * Remote links attached in Jira, links you added in the app, and links
   * found in the description/comments; de-duplicated by URL, local and Jira
   * first.
   */
  links: IssueWebLink[];
  /**
   * Jira's Development panel; null until fetched or when the site has no dev
   * tool integration.
   */
  development: IssueDevelopment | null;
  /**
   * When the user last opened this issue in the app (epoch ms), before the
   * current open: comments after it are new. Null: never opened.
   */
  seenAt: number | null;
  /**
   * What the status picker offers: the statuses the issue's workflow leads
   * to from its status, as last read; else (never read, or a move still
   * waiting) its project's statuses. The current one is left out.
   */
  statusChoices: IssueStatus[];
  /** A status, assignee or field change not in Jira yet, or refused: each field's markers. */
  pendingFields: {
    status?: SyncMarkers;
    assignee?: SyncMarkers;
    fields: Partial<Record<EditableField, SyncMarkers>>;
  };
  /** Jira's rich text for the description (ADF), for the editor; null until read. */
  descriptionAdf: unknown;
  /** The priority field's choices (the site's, kept for offline). */
  priorityChoices: { id: string; name: string }[];
  /** The site's issue link types (kept for offline; Jira's defaults until read). */
  linkTypes: IssueLinkType[];
  /**
   * The epics it can be put in: the project's epics the app knows; empty
   * for a subtask or an epic, which can't.
   */
  epicChoices: { key: string; summary: string }[];
  /**
   * The sprint can change: the site's sprint field is known, and it isn't a
   * subtask (which goes with its parent) or an epic.
   */
  canSprint: boolean;
  /** The site has a "Start date" field (it can be set). */
  hasStartDate: boolean;
  /** Story points; null when the site's points field isn't known (yet). */
  points: { value: number | null } | null;
}

/** An issue without what's costly to read (`issueFields`). */
export type IssueFields = Omit<
  IssueDetails,
  | 'description'
  | 'descriptionAdf'
  | 'comments'
  | 'attachments'
  | 'worklogs'
  | 'activity'
  | 'links'
  | 'development'
  | 'detailsSyncedAt'
  | 'seenAt'
>;

/** An issue in an epic, with what the epic page shows and sums. */
export interface EpicChild extends Issue {
  /** Story points, when the site has the field and the issue a value. */
  points?: number;
  /** As the issue page's: `assigneeOf` reads both. */
  assignee?: IssueDetails['assignee'];
  /** Fix version names. */
  fixVersions: string[];
  /** When Jira resolved it (epoch ms), for the Timeline's burn-up. */
  resolvedAt?: number;
  /** Its open sprint's start and end days, as far as Jira set them. */
  sprint?: { start?: string; end?: string };
}

/**
 * One status change from an issue's Jira changelog, for the burn-up's
 * status line (query `statusHistory`). Epoch ms; statuses by id and name.
 */
export interface StatusMove {
  at: number;
  fromId?: string;
  from?: string;
  toId: string;
  to: string;
}

export interface EpicPage {
  /** Jira's order (oldest first); empty until fetched. */
  children: EpicChild[];
  progress: EpicProgress;
  /** The children's fix versions, by name. */
  releases: EpicRelease[];
}

/** One epic of a project, with its issues (all of them once read). */
export interface ProjectEpic {
  epic: EpicChild;
  children: EpicChild[];
  /** Its issues were read from Jira at least once. */
  synced: boolean;
}

/**
 * What a project's issues add up to, for its page's head and panel
 * (`projectSummary`): the epic page's progress and releases over every
 * issue in it, its epics and the figures under the bar.
 */
export interface ProjectPage {
  progress: EpicProgress;
  releases: EpicRelease[];
  /** Every issue it counts (no epics, no subtasks), each once: the burn-up's. */
  issues: EpicChild[];
  /** Its epics, in the sidebar's order then its list's. */
  epics: ProjectEpic[];
  /** Counted issues not done. */
  open: number;
  /** Of those, with nobody on them. */
  unassigned: number;
}
