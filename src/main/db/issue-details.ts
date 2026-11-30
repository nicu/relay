import type {
  Attachment,
  IssueComment,
  IssueDevelopment,
  IssueStatus,
  IssueWorklog,
} from '../../shared/data/models';
import type { RichTextField } from '../../shared/rich-fields';
import type { TransitionSet } from '../../shared/jira-site';
import { rowsOf, transaction, type Database } from './database';
import {
  parseRichValues,
  parseScreen,
  type IssueFieldsRow,
  type StoredRichValue,
} from './issue-fields';
import type { IssueRow } from './issues';
import { parseJson } from './json';

/** One `issue_attachments` row as sync writes it. */
export interface IssueAttachmentRow {
  id: string;
  issue_key: string;
  filename: string;
  mime_type: string;
  size: number;
  author: string | null;
  created_at: number;
}

const ATTACHMENT_COLUMNS = [
  'id',
  'issue_key',
  'filename',
  'mime_type',
  'size',
  'author',
  'created_at',
] as const satisfies readonly (keyof IssueAttachmentRow)[];

const toAttachment = (row: IssueAttachmentRow): Attachment => ({
  id: row.id,
  filename: row.filename,
  mimeType: row.mime_type,
  size: row.size,
  author: row.author ?? undefined,
  createdAt: row.created_at,
});

/** One `issue_remote_links` row: a link attached to the issue in Jira. */
export interface IssueRemoteLinkRow {
  id: string;
  issue_key: string;
  url: string;
  title: string;
  position: number;
}

/**
 * What the `issue:KEY` refresh reads besides the details. Absent: not read
 * this time (a failed call), so the stored value stays.
 */
export interface IssueExtras {
  remoteLinks?: IssueRemoteLinkRow[];
  /** Null: Jira reports no development information. */
  development?: IssueDevelopment | null;
  /** The moves the issue has from its status (and that status). */
  transitions?: TransitionSet;
  /** The rich-text custom fields on its edit screen, in order. */
  fieldScreen?: RichTextField[];
}

/** One `issue_comments` row as sync writes it. */
export interface IssueCommentRow {
  id: string;
  issue_key: string;
  author_id: string | null;
  author_name: string | null;
  author_avatar: string | null;
  body_md: string;
  /** Jira's ADF (JSON), when read since rich text is kept. */
  body_adf?: string | null;
  created_at: number;
  updated_at: number;
}

/** One `issue_worklogs` row: anyone's time on the issue. */
export interface IssueWorklogRow {
  id: string;
  issue_key: string;
  author_id: string | null;
  author_name: string | null;
  author_avatar: string | null;
  started_at: number;
  seconds: number;
  comment: string | null;
}

const WORKLOG_COLUMNS = [
  'id',
  'issue_key',
  'author_id',
  'author_name',
  'author_avatar',
  'started_at',
  'seconds',
  'comment',
] as const satisfies readonly (keyof IssueWorklogRow)[];

const toIssueWorklog = (row: IssueWorklogRow): IssueWorklog => ({
  id: row.id,
  author: row.author_id
    ? {
        id: row.author_id,
        name: row.author_name ?? row.author_id,
        avatarUrl: row.author_avatar ?? undefined,
      }
    : undefined,
  startedAt: row.started_at,
  seconds: row.seconds,
  comment: row.comment ?? undefined,
});

/** What sync stores for one issue: its description, whole thread and attachments. */
export interface IssueDetailsRow {
  key: string;
  description_md: string;
  /** What the description holds that an edit here would drop (JSON list). */
  description_lossy?: string | null;
  /** Jira's ADF for the description (JSON). */
  description_adf?: string | null;
  comments: IssueCommentRow[];
  attachments: IssueAttachmentRow[];
  /** Everyone's worklogs; absent: not read this time, the stored ones stay. */
  worklogs?: IssueWorklogRow[];
  /**
   * The site's rich-text fields' values (JSON, `issue-fields.ts`); absent:
   * none was asked for, the stored ones stay.
   */
  rich_fields?: string;
  /**
   * The issue's own row from the same read (status, assignee, …), for the
   * caller to refresh through the issues repository; not stored here.
   */
  issue?: IssueRow;
}

const COMMENT_COLUMNS = [
  'id',
  'issue_key',
  'author_id',
  'author_name',
  'author_avatar',
  'body_md',
  'body_adf',
  'created_at',
  'updated_at',
] as const satisfies readonly (keyof IssueCommentRow)[];

/** A stored ADF document, or undefined when none was kept (or unreadable). */
function parseAdf(json: string | null | undefined): unknown {
  return parseJson<unknown>(json, undefined);
}

/** A comment as read for a thread: with the local id it had, if any. */
type ThreadCommentRow = IssueCommentRow & { local_id?: string | null };

function toComment(row: ThreadCommentRow): IssueComment {
  return {
    id: row.id,
    ...(row.local_id ? { localId: row.local_id } : {}),
    author: row.author_id
      ? {
          id: row.author_id,
          name: row.author_name ?? row.author_id,
          avatarUrl: row.author_avatar ?? undefined,
        }
      : undefined,
    body: row.body_md,
    adf: parseAdf(row.body_adf),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export interface IssueDetailsRepository {
  /**
   * The stored description, what an edit here would drop from it, and when
   * it was fetched; null if never.
   */
  details(key: string): {
    description: string;
    /** Jira's ADF for it, when kept. */
    adf: unknown;
    syncedAt: number;
  } | null;
  /**
   * Stores an issue created in the app's description as its details (its
   * thread empty), unless they're stored; not a sync write.
   */
  ensure(key: string, markdown: string, adf: unknown, at: number): void;
  /** Changes the stored description (the outbox's local writes). */
  setDescription(key: string, markdown: string, adf?: unknown): void;
  /** The issue's rich-text fields' values and edit screen; null if never fetched. */
  richFields(key: string): IssueFieldsRow | null;
  /** Changes one rich-text field's stored value (the outbox's local writes). */
  setRichField(key: string, id: string, value: StoredRichValue): void;
  /** The issue's comments, oldest first. */
  comments(key: string): IssueComment[];
  /** The issue's attachments, oldest first. */
  attachments(key: string): Attachment[];
  /** One attachment by id, wherever it is attached. */
  attachment(id: string): Attachment | null;
  /** Links attached to the issue in Jira, in Jira's order. */
  remoteLinks(key: string): IssueRemoteLinkRow[];
  /** The Development panel as last read, or null (never read, or none). */
  development(key: string): IssueDevelopment | null;
  /** `development` for several issues in one read; unread ones are absent. */
  developments(keys: string[]): Map<string, IssueDevelopment>;
  /**
   * The statuses the issue could move to when last read, or null if never
   * (the status picker then offers the project's statuses).
   */
  transitions(key: string): IssueStatus[] | null;
  /** The moves as read, with the status they're from and when; null: never read. */
  transitionSet(key: string): (TransitionSet & { syncedAt: number }) | null;
  /** When the development information was last read, or null if never. */
  developmentSyncedAt(key: string): number | null;
  /** Jira refused one of the stored moves: none of them stand. */
  forgetTransitions(key: string): void;
  /** Stores what the refresh read besides the details; absent parts stay. */
  replaceExtras(key: string, extras: IssueExtras, syncedAt: number): void;
  /** Makes these the issue's description and whole comment thread. */
  replace(row: IssueDetailsRow, syncedAt: number): void;
  /** `replace` for several issues, in one transaction. */
  replaceMany(rows: IssueDetailsRow[], syncedAt: number): void;
  /**
   * Adds or updates comments of an issue whose details are stored, keeping
   * its description. `complete`: these are the whole thread, so comments
   * missing from it were deleted. Does nothing for an issue never fetched.
   */
  mergeComments(
    key: string,
    comments: IssueCommentRow[],
    complete: boolean,
  ): void;
  /**
   * Forgets every issue's details, remote links and development (Clear
   * data); links the user added stay.
   */
  clear(): void;
  /** The issue's worklogs (everyone's), by start. */
  worklogs(key: string): IssueWorklog[];
  /** One stored issue worklog as a row. */
  worklogRow(id: string): IssueWorklogRow | null;
  /** Adds or replaces one issue worklog (the outbox's local writes). */
  putWorklog(row: IssueWorklogRow): void;
  removeWorklog(id: string): void;
  /** One stored attachment as a row. */
  attachmentRow(id: string): IssueAttachmentRow | null;
  /** Adds or replaces one attachment (the outbox's local writes). */
  putAttachment(row: IssueAttachmentRow): void;
  removeAttachment(id: string): void;
  /** One stored comment as a row, wherever it is. */
  commentRow(id: string): IssueCommentRow | null;
  /** Adds or replaces one comment (the outbox's local writes). */
  putComment(row: IssueCommentRow): void;
  removeComment(id: string): void;
  /**
   * Called inside the transaction of every write from Jira (the issues it
   * touched; none given: all of them), so the outbox can put its pending
   * changes back over Jira's copy.
   */
  onSynced(listener: (keys?: string[]) => void): void;
}

export function createIssueDetailsRepository(
  db: Database,
): IssueDetailsRepository {
  const selectDetails = db.prepare(
    'SELECT description_md, description_lossy, description_adf, synced_at FROM issue_details WHERE key = ?',
  );
  const selectComments = db.prepare(
    // With the local id a comment written here had (outbox_ids), which a
    // window may still hold: an edit opened before Jira's copy came.
    `SELECT ${COMMENT_COLUMNS.join(', ')},
            (SELECT local_id FROM outbox_ids WHERE jira_id = issue_comments.id
              LIMIT 1) AS local_id
       FROM issue_comments
      WHERE issue_key = ? ORDER BY created_at, id`,
  );
  const upsertDetails = db.prepare(
    `INSERT INTO issue_details
       (key, description_md, description_lossy, description_adf, rich_fields,
        synced_at)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT (key) DO UPDATE SET
       description_md = excluded.description_md,
       description_lossy = excluded.description_lossy,
       description_adf = excluded.description_adf,
       rich_fields = coalesce(excluded.rich_fields, issue_details.rich_fields),
       synced_at = excluded.synced_at`,
  );
  const selectRichFields = db.prepare(
    'SELECT rich_fields, field_screen FROM issue_details WHERE key = ?',
  );
  const updateRichFields = db.prepare(
    'UPDATE issue_details SET rich_fields = ? WHERE key = ?',
  );
  const updateFieldScreen = db.prepare(
    'UPDATE issue_details SET field_screen = ? WHERE key = ?',
  );
  const readRichFields = (key: string): IssueFieldsRow | null => {
    const row = selectRichFields.get(key) as
      | { rich_fields: string | null; field_screen: string | null }
      | undefined;
    if (!row) return null;
    return {
      values: parseRichValues(row.rich_fields),
      screen: parseScreen(row.field_screen),
    };
  };
  const updateDescription = db.prepare(
    'UPDATE issue_details SET description_md = ?, description_adf = ? WHERE key = ?',
  );
  const removeComments = db.prepare(
    'DELETE FROM issue_comments WHERE issue_key = ?',
  );
  const selectAttachments = db.prepare(
    `SELECT ${ATTACHMENT_COLUMNS.join(', ')} FROM issue_attachments
      WHERE issue_key = ? ORDER BY created_at, id`,
  );
  const selectAttachment = db.prepare(
    `SELECT ${ATTACHMENT_COLUMNS.join(', ')} FROM issue_attachments WHERE id = ?`,
  );
  const removeAttachments = db.prepare(
    'DELETE FROM issue_attachments WHERE issue_key = ?',
  );
  // An attachment id is global in Jira; the upsert re-files a moved issue's.
  const upsertAttachment = db.prepare(
    `INSERT INTO issue_attachments (${ATTACHMENT_COLUMNS.join(', ')})
     VALUES (${ATTACHMENT_COLUMNS.map((column) => `:${column}`).join(', ')})
     ON CONFLICT (id) DO UPDATE SET ${ATTACHMENT_COLUMNS.filter(
       (c) => c !== 'id',
     )
       .map((column) => `${column} = excluded.${column}`)
       .join(', ')}`,
  );
  // A comment id is global in Jira; the upsert re-files a moved issue's thread.
  const upsertComment = db.prepare(
    `INSERT INTO issue_comments (${COMMENT_COLUMNS.join(', ')})
     VALUES (${COMMENT_COLUMNS.map((column) => `:${column}`).join(', ')})
     ON CONFLICT (id) DO UPDATE SET ${COMMENT_COLUMNS.filter((c) => c !== 'id')
       .map((column) => `${column} = excluded.${column}`)
       .join(', ')}`,
  );

  const selectRemoteLinks = db.prepare(
    `SELECT id, issue_key, url, title, position FROM issue_remote_links
      WHERE issue_key = ? ORDER BY position`,
  );
  const removeRemoteLinks = db.prepare(
    'DELETE FROM issue_remote_links WHERE issue_key = ?',
  );
  // A remote link id is global in Jira; the upsert re-files a moved issue's.
  const upsertRemoteLink = db.prepare(
    `INSERT INTO issue_remote_links (id, issue_key, url, title, position)
     VALUES (:id, :issue_key, :url, :title, :position)
     ON CONFLICT (id) DO UPDATE SET issue_key = excluded.issue_key,
       url = excluded.url, title = excluded.title, position = excluded.position`,
  );
  const selectTransitions = db.prepare(
    'SELECT json, synced_at FROM issue_transitions WHERE key = ?',
  );
  // Rows written before moves kept their transition and origin were a plain
  // list of statuses: those read as not read yet.
  const readSet = (key: string) => {
    const row = selectTransitions.get(key) as
      | { json: string; synced_at: number }
      | undefined;
    if (!row) return null;
    try {
      const set = JSON.parse(row.json) as TransitionSet | unknown[];
      return Array.isArray(set) ? null : { ...set, syncedAt: row.synced_at };
    } catch {
      return null;
    }
  };
  const selectStatus = db.prepare('SELECT status_id FROM issues WHERE key = ?');
  const removeTransitions = db.prepare(
    'DELETE FROM issue_transitions WHERE key = ?',
  );
  const upsertTransitions = db.prepare(
    `INSERT INTO issue_transitions (key, json, synced_at) VALUES (?, ?, ?)
     ON CONFLICT (key) DO UPDATE SET
       json = excluded.json, synced_at = excluded.synced_at`,
  );
  const selectDevelopment = db.prepare(
    'SELECT json, synced_at FROM issue_development WHERE key = ?',
  );
  const selectDevelopments = db.prepare(
    `SELECT key, json FROM issue_development
      WHERE key IN (SELECT value FROM json_each(?))`,
  );
  const upsertDevelopment = db.prepare(
    `INSERT INTO issue_development (key, json, synced_at) VALUES (?, ?, ?)
     ON CONFLICT (key) DO UPDATE SET
       json = excluded.json, synced_at = excluded.synced_at`,
  );

  const selectWorklogs = db.prepare(
    `SELECT ${WORKLOG_COLUMNS.join(', ')} FROM issue_worklogs
      WHERE issue_key = ? ORDER BY started_at, id`,
  );
  const selectWorklog = db.prepare(
    `SELECT ${WORKLOG_COLUMNS.join(', ')} FROM issue_worklogs WHERE id = ?`,
  );
  const removeWorklogs = db.prepare(
    'DELETE FROM issue_worklogs WHERE issue_key = ?',
  );
  const deleteWorklog = db.prepare('DELETE FROM issue_worklogs WHERE id = ?');
  // A worklog id is global in Jira; the upsert re-files a moved issue's.
  const upsertWorklog = db.prepare(
    `INSERT INTO issue_worklogs (${WORKLOG_COLUMNS.join(', ')})
     VALUES (${WORKLOG_COLUMNS.map((column) => `:${column}`).join(', ')})
     ON CONFLICT (id) DO UPDATE SET ${WORKLOG_COLUMNS.filter((c) => c !== 'id')
       .map((column) => `${column} = excluded.${column}`)
       .join(', ')}`,
  );
  const deleteAttachment = db.prepare(
    'DELETE FROM issue_attachments WHERE id = ?',
  );
  const selectComment = db.prepare(
    `SELECT ${COMMENT_COLUMNS.join(', ')} FROM issue_comments WHERE id = ?`,
  );
  const deleteComment = db.prepare('DELETE FROM issue_comments WHERE id = ?');

  const listeners: ((keys?: string[]) => void)[] = [];
  const synced = (keys?: string[]) => {
    for (const listener of listeners) listener(keys);
  };

  const write = (row: IssueDetailsRow, syncedAt: number) => {
    upsertDetails.run(
      row.key,
      row.description_md,
      row.description_lossy ?? null,
      row.description_adf ?? null,
      row.rich_fields ?? null,
      syncedAt,
    );
    removeComments.run(row.key);
    for (const comment of row.comments)
      upsertComment.run({ body_adf: null, ...comment });
    removeAttachments.run(row.key);
    for (const file of row.attachments) upsertAttachment.run({ ...file });
    if (row.worklogs) {
      removeWorklogs.run(row.key);
      for (const worklog of row.worklogs) upsertWorklog.run({ ...worklog });
    }
  };

  return {
    details(key) {
      const row = selectDetails.get(key) as
        | {
            description_md: string;
            description_lossy: string | null;
            description_adf: string | null;
            synced_at: number;
          }
        | undefined;
      if (!row) return null;
      return {
        description: row.description_md,
        adf: parseAdf(row.description_adf),
        syncedAt: row.synced_at,
      };
    },
    comments(key) {
      return rowsOf<ThreadCommentRow>(selectComments.all(key)).map(toComment);
    },
    attachments(key) {
      return rowsOf<IssueAttachmentRow>(selectAttachments.all(key)).map(
        toAttachment,
      );
    },
    attachment(id) {
      const row = selectAttachment.get(id) as IssueAttachmentRow | undefined;
      return row ? toAttachment(row) : null;
    },
    remoteLinks(key) {
      return rowsOf<IssueRemoteLinkRow>(selectRemoteLinks.all(key));
    },
    development(key) {
      const row = selectDevelopment.get(key) as { json: string } | undefined;
      if (!row) return null;
      try {
        return JSON.parse(row.json) as IssueDevelopment | null;
      } catch {
        return null;
      }
    },
    developments(keys) {
      const found = new Map<string, IssueDevelopment>();
      const rows = selectDevelopments.all(JSON.stringify(keys)) as {
        key: string;
        json: string;
      }[];
      for (const row of rows) {
        try {
          const dev = JSON.parse(row.json) as IssueDevelopment | null;
          if (dev) found.set(row.key, dev);
        } catch {
          // Unreadable: as if never read.
        }
      }
      return found;
    },
    transitions(key) {
      const set = readSet(key);
      if (!set) return null;
      // Read from another status: they aren't its moves now.
      const now = selectStatus.get(key) as { status_id: string } | undefined;
      if (set.from && now && now.status_id !== set.from) return null;
      return set.moves.map((move) => move.to);
    },
    transitionSet: readSet,
    forgetTransitions(key) {
      removeTransitions.run(key);
    },
    developmentSyncedAt(key) {
      const row = selectDevelopment.get(key) as
        | { synced_at: number }
        | undefined;
      return row?.synced_at ?? null;
    },
    replaceExtras(key, extras, syncedAt) {
      transaction(db, () => {
        if (extras.remoteLinks) {
          removeRemoteLinks.run(key);
          for (const link of extras.remoteLinks)
            upsertRemoteLink.run({ ...link });
        }
        if (extras.transitions) {
          upsertTransitions.run(
            key,
            JSON.stringify(extras.transitions),
            syncedAt,
          );
        }
        if (extras.fieldScreen) {
          updateFieldScreen.run(JSON.stringify(extras.fieldScreen), key);
        }
        if (extras.development !== undefined) {
          upsertDevelopment.run(
            key,
            JSON.stringify(extras.development),
            syncedAt,
          );
        }
      });
    },
    replace(row, syncedAt) {
      transaction(db, () => {
        write(row, syncedAt);
        synced([row.key]);
      });
    },
    replaceMany(rows, syncedAt) {
      transaction(db, () => {
        for (const row of rows) write(row, syncedAt);
        synced(rows.map((row) => row.key));
      });
    },
    mergeComments(key, comments, complete) {
      if (!selectDetails.get(key)) return;
      transaction(db, () => {
        if (complete) removeComments.run(key);
        for (const comment of comments)
          upsertComment.run({ body_adf: null, ...comment });
        synced([key]);
      });
    },
    clear() {
      transaction(db, () => {
        db.exec('DELETE FROM issue_comments');
        db.exec('DELETE FROM issue_attachments');
        db.exec('DELETE FROM issue_remote_links');
        db.exec('DELETE FROM issue_development');
        db.exec('DELETE FROM issue_transitions');
        db.exec('DELETE FROM issue_worklogs');
        db.exec('DELETE FROM issue_details');
        synced();
      });
    },
    ensure(key, markdown, adf, at) {
      if (selectDetails.get(key)) return;
      upsertDetails.run(
        key,
        markdown,
        null,
        adf === undefined || adf === null ? null : JSON.stringify(adf),
        null,
        at,
      );
    },
    setDescription(key, markdown, adf) {
      updateDescription.run(
        markdown,
        adf === undefined ? null : JSON.stringify(adf),
        key,
      );
    },
    richFields: readRichFields,
    setRichField(key, id, value) {
      const stored = readRichFields(key);
      if (!stored) return;
      updateRichFields.run(
        JSON.stringify({ ...stored.values, [id]: value }),
        key,
      );
    },
    worklogs(key) {
      return rowsOf<IssueWorklogRow>(selectWorklogs.all(key)).map(
        toIssueWorklog,
      );
    },
    worklogRow(id) {
      return (selectWorklog.get(id) as IssueWorklogRow | undefined) ?? null;
    },
    putWorklog(row) {
      upsertWorklog.run({ ...row });
    },
    removeWorklog(id) {
      deleteWorklog.run(id);
    },
    attachmentRow(id) {
      return (
        (selectAttachment.get(id) as IssueAttachmentRow | undefined) ?? null
      );
    },
    putAttachment(row) {
      upsertAttachment.run({ ...row });
    },
    removeAttachment(id) {
      deleteAttachment.run(id);
    },
    commentRow(id) {
      return (selectComment.get(id) as IssueCommentRow | undefined) ?? null;
    },
    putComment(row) {
      upsertComment.run({ body_adf: null, ...row });
    },
    removeComment(id) {
      deleteComment.run(id);
    },
    onSynced(listener) {
      listeners.push(listener);
    },
  };
}
