// Renderer-facing entity types. Main maps Jira DTOs and SQLite rows into these;
// Jira-specific shapes (ADF, field ids) never reach this file.

export type StatusCategory = 'new' | 'indeterminate' | 'done';

export interface IssueStatus {
  id: string;
  name: string;
  category: StatusCategory;
}

/** A reference to another issue (a subtask's parent, a story's epic). */
export interface IssueRef {
  key: string;
  summary: string;
}

export interface Issue {
  key: string;
  id: string;
  projectKey: string;
  summary: string;
  status: IssueStatus;
  /** Issue type name: Story, Bug, Task, Sub-task, ... */
  type: string;
  /** Set for subtasks: the issue they belong to. */
  parent?: IssueRef;
  /** The epic this issue rolls up to, when Jira reports one. */
  epic?: IssueRef;
  assigneeId?: string;
  /** Epoch milliseconds. */
  createdAt: number;
  updatedAt: number;
}

/** What every read returns: the local data and when its topic last synced. */
export interface Snapshot<T> {
  data: T;
  syncedAt: number | null;
}
