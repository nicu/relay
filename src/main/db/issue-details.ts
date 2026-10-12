import type { Attachment, IssueComment } from '../../shared/data/models';
import { transaction, type Database } from './database';
import type { IssueRow } from './issues';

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

/** One `issue_comments` row as sync writes it. */
export interface IssueCommentRow {
  id: string;
  issue_key: string;
  author_id: string | null;
  author_name: string | null;
  author_avatar: string | null;
  body_md: string;
  created_at: number;
  updated_at: number;
}

/** What sync stores for one issue: its description, whole thread and attachments. */
export interface IssueDetailsRow {
  key: string;
  description_md: string;
  comments: IssueCommentRow[];
  attachments: IssueAttachmentRow[];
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
  'created_at',
  'updated_at',
] as const satisfies readonly (keyof IssueCommentRow)[];

function toComment(row: IssueCommentRow): IssueComment {
  return {
    id: row.id,
    author: row.author_id
      ? {
          id: row.author_id,
          name: row.author_name ?? row.author_id,
          avatarUrl: row.author_avatar ?? undefined,
        }
      : undefined,
    body: row.body_md,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export interface IssueDetailsRepository {
  /** The stored description and when it was fetched, or null if never. */
  details(key: string): { description: string; syncedAt: number } | null;
  /** The issue's comments, oldest first. */
  comments(key: string): IssueComment[];
  /** The issue's attachments, oldest first. */
  attachments(key: string): Attachment[];
  /** One attachment by id, wherever it is attached. */
  attachment(id: string): Attachment | null;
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
  /** Forgets every issue's details (on disconnect, Clear cache). */
  clear(): void;
}

export function createIssueDetailsRepository(
  db: Database,
): IssueDetailsRepository {
  const selectDetails = db.prepare(
    'SELECT description_md, synced_at FROM issue_details WHERE key = ?',
  );
  const selectComments = db.prepare(
    `SELECT ${COMMENT_COLUMNS.join(', ')} FROM issue_comments
      WHERE issue_key = ? ORDER BY created_at, id`,
  );
  const upsertDetails = db.prepare(
    `INSERT INTO issue_details (key, description_md, synced_at) VALUES (?, ?, ?)
     ON CONFLICT (key) DO UPDATE SET
       description_md = excluded.description_md, synced_at = excluded.synced_at`,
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

  const replace = (row: IssueDetailsRow, syncedAt: number) => {
    transaction(db, () => {
      upsertDetails.run(row.key, row.description_md, syncedAt);
      removeComments.run(row.key);
      for (const comment of row.comments) upsertComment.run({ ...comment });
      removeAttachments.run(row.key);
      for (const file of row.attachments) upsertAttachment.run({ ...file });
    });
  };

  return {
    details(key) {
      const row = selectDetails.get(key) as
        | { description_md: string; synced_at: number }
        | undefined;
      return row
        ? { description: row.description_md, syncedAt: row.synced_at }
        : null;
    },
    comments(key) {
      return (selectComments.all(key) as unknown as IssueCommentRow[]).map(
        toComment,
      );
    },
    attachments(key) {
      return (
        selectAttachments.all(key) as unknown as IssueAttachmentRow[]
      ).map(toAttachment);
    },
    attachment(id) {
      const row = selectAttachment.get(id) as IssueAttachmentRow | undefined;
      return row ? toAttachment(row) : null;
    },
    replace,
    replaceMany(rows, syncedAt) {
      transaction(db, () => {
        for (const row of rows) replace(row, syncedAt);
      });
    },
    mergeComments(key, comments, complete) {
      if (!selectDetails.get(key)) return;
      transaction(db, () => {
        if (complete) removeComments.run(key);
        for (const comment of comments) upsertComment.run({ ...comment });
      });
    },
    clear() {
      transaction(db, () => {
        db.exec('DELETE FROM issue_comments');
        db.exec('DELETE FROM issue_attachments');
        db.exec('DELETE FROM issue_details');
      });
    },
  };
}
