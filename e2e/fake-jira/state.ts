// The fake Jira's data: what the demo seeded, read from the demo folder's
// database, so the first refresh reads back what the app already shows.
// Every write the server takes changes it, as Jira would.

import { existsSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export interface User {
  accountId: string;
  displayName: string;
  emailAddress?: string;
}

export interface Comment {
  id: string;
  author: User;
  body: unknown;
  created: string;
  updated: string;
}

export interface Worklog {
  id: string;
  issueId: string;
  author: User;
  started: string;
  timeSpentSeconds: number;
  comment?: unknown;
  updated: string;
}

export interface HistoryItem {
  field: string;
  fieldId: string;
  from: string | null;
  fromString: string | null;
  to: string | null;
  toString: string | null;
}

export interface History {
  id: string;
  author: User;
  created: string;
  items: HistoryItem[];
}

/**
 * A link as `POST /issueLink` named its sides: `inwardIssue` is the issue its
 * outward words read from (Blocks: `inwardIssue` blocks `outwardIssue`), so
 * its own `issuelinks` lists the other as `outwardIssue`. Jira's docs call
 * the create's outward issue "from"; sites are reported to do it this way,
 * and the app reads back which way a link landed (jira/issue-links.ts).
 */
export interface Link {
  id: string;
  type: { name: string; inward: string; outward: string };
  inwardIssue: string;
  outwardIssue: string;
}

export interface Attachment {
  id: string;
  filename: string;
  mimeType: string;
  size: number;
  author: User;
  created: string;
  content: Buffer;
}

export interface Issue {
  id: string;
  key: string;
  /** Jira's fields, but the ones below, which are kept apart. */
  fields: Record<string, unknown>;
  comments: Comment[];
  worklogs: Worklog[];
  attachments: Attachment[];
  histories: History[];
  watching: boolean;
  /** What the dev tool (GitHub) reports: the dev-status routes' answers. */
  development: Development | null;
}

/** An issue's Development panel, as the demo stores it (IssueDevelopment). */
export interface Development {
  branches: { name: string; url?: string; repo?: string }[];
  pullRequests: {
    id: string;
    title: string;
    url?: string;
    status: 'open' | 'merged' | 'declined' | 'draft';
    review?: 'approved' | 'changes-requested' | 'pending';
    updatedAt?: number;
  }[];
  commits: {
    count: number;
    latest?: { id: string; url?: string; at?: number };
  };
  builds?: { passed: number; failed: number; total: number };
}

export interface Status {
  id: string;
  name: string;
  category: 'new' | 'indeterminate' | 'done';
}

export interface Version {
  id: string;
  name: string;
  released: boolean;
  archived: boolean;
  projectId: number;
  /** YYYY-MM-DD, as Jira gives it; none when the release has no day. */
  releaseDate?: string;
}

/** A field a transition's screen asks for (`expand=transitions.fields`). */
export interface ScreenField {
  required: boolean;
  name: string;
  hasDefaultValue?: boolean;
  schema: { type: string; system?: string; custom?: string; items?: string };
  allowedValues?: { id: string; name: string }[];
  operations?: string[];
}

export interface State {
  me: User;
  users: Map<string, User>;
  issues: Map<string, Issue>;
  /** Each project's workflow, in its order. */
  statuses: Map<string, Status[]>;
  priorities: { id: string; name: string }[];
  issueTypes: Record<string, { id: string; name: string; subtask: boolean }[]>;
  projects: { id: string; key: string; name: string }[];
  versions: Map<string, Version[]>;
  linkTypes: Link['type'][];
  links: Link[];
  /** Worklogs deleted, and when: `GET /worklog/deleted`. */
  deletedWorklogs: { id: string; at: number }[];
  /** How many of an issue's worklogs a search brings inline. */
  worklogsInline: number;
  /** How many of an issue's newest changes a search brings inline. */
  changelogInline: number;
  /** Screens of the moves into a status, by status id. */
  screens: Map<string, Record<string, ScreenField>>;
  next: { id: number };
  /** Jira's clock: real time, or the demo's moment running on (FakeJira). */
  now: () => number;
}

/** The demo's database, wherever the app put the account's folder. */
export function demoDatabase(folder: string) {
  const file = readdirSync(folder, { recursive: true, encoding: 'utf8' }).find(
    (name) => path.basename(name) === 'relay.db',
  );
  if (!file) throw new Error('The demo has no database yet.');
  const db = new DatabaseSync(path.join(folder, file));
  db.exec('PRAGMA busy_timeout = 5000');
  // Jira's copy is the cache beside it (docs/data-layer.md › Two files).
  const cache = path.join(folder, path.dirname(file), 'cache.db');
  if (existsSync(cache)) db.prepare('ATTACH DATABASE ? AS cache').run(cache);
  return db;
}

const iso = (at: number) => new Date(at).toISOString();
const parse = <T>(text: unknown, fallback: T): T => {
  try {
    return typeof text === 'string' ? (JSON.parse(text) as T) : fallback;
  } catch {
    return fallback;
  }
};

type Row = Record<string, unknown>;
const text = (row: Row, column: string) => String(row[column] ?? '');

/** The seed as Jira would hold it. */
export function loadState(folder: string): State {
  const db = demoDatabase(folder);
  try {
    const setting = <T>(key: string, fallback: T) =>
      parse(
        db.prepare('SELECT value FROM settings WHERE key = ?').get(key)?.value,
        fallback,
      );
    const account = setting<{ id: string; name: string } | null>(
      'jira.account',
      null,
    );
    if (!account) throw new Error('The demo has no account yet.');
    const me: User = {
      accountId: account.id,
      displayName: account.name,
      emailAddress: setting<string>('jira.email', ''),
    };
    const users = new Map<string, User>([[me.accountId, me]]);
    const person = (value: unknown): User | null => {
      const user = value as { accountId?: string; displayName?: string } | null;
      if (!user?.accountId) return null;
      const known = users.get(user.accountId) ?? {
        accountId: user.accountId,
        displayName: user.displayName ?? user.accountId,
      };
      users.set(known.accountId, known);
      return known;
    };

    const issues = new Map<string, Issue>();
    for (const row of db.prepare('SELECT key, raw FROM issues').all()) {
      const raw = parse<{ id?: string; key?: string; fields?: Row }>(
        row.raw,
        {},
      );
      // Only what Jira has: the app's own new issues aren't there.
      if (!raw.id || !raw.key || !/^[A-Z]+-\d+$/.test(raw.key)) continue;
      const fields = { ...raw.fields };
      delete fields.comment;
      delete fields.worklog;
      delete fields.attachment;
      person(fields.assignee);
      person(fields.reporter);
      issues.set(raw.key, {
        id: raw.id,
        key: raw.key,
        fields: {
          issuelinks: [],
          fixVersions: [],
          components: [],
          subtasks: [],
          ...fields,
        },
        comments: [],
        worklogs: [],
        attachments: [],
        histories: [],
        watching: false,
        development: null,
      });
    }
    for (const row of db
      .prepare('SELECT key, json FROM issue_development')
      .all()) {
      const issue = issues.get(text(row, 'key'));
      if (issue) issue.development = parse<Development | null>(row.json, null);
    }
    for (const row of db
      .prepare('SELECT key, description_adf FROM issue_details')
      .all()) {
      const issue = issues.get(text(row, 'key'));
      if (issue && row.description_adf)
        issue.fields.description = parse(row.description_adf, null);
    }
    for (const row of db
      .prepare('SELECT * FROM issue_comments ORDER BY created_at, id')
      .all()) {
      const issue = issues.get(text(row, 'issue_key'));
      const author = person({
        accountId: row.author_id,
        displayName: row.author_name,
      });
      if (!issue || !author) continue;
      issue.comments.push({
        id: text(row, 'id'),
        author,
        body: parse(row.body_adf, null),
        created: iso(Number(row.created_at)),
        updated: iso(Number(row.updated_at)),
      });
    }
    for (const row of db
      .prepare('SELECT * FROM worklogs ORDER BY started_at')
      .all()) {
      const issue = issues.get(text(row, 'issue_key'));
      const raw = parse<{ author?: unknown; comment?: unknown }>(row.raw, {});
      const author = person(raw.author) ?? me;
      if (!issue) continue;
      issue.worklogs.push({
        id: text(row, 'id'),
        issueId: issue.id,
        author,
        started: iso(Number(row.started_at)),
        timeSpentSeconds: Number(row.seconds),
        ...(raw.comment ? { comment: raw.comment } : {}),
        updated: iso(Number(row.started_at)),
      });
    }

    const statuses = new Map<string, Status[]>();
    for (const row of db
      .prepare('SELECT * FROM project_statuses ORDER BY position')
      .all()) {
      const project = text(row, 'project_key');
      statuses.set(project, [
        ...(statuses.get(project) ?? []),
        {
          id: text(row, 'status_id'),
          name: text(row, 'name'),
          category: text(row, 'category') as Status['category'],
        },
      ]);
    }

    const projectKeys = [
      ...new Set([...issues.values()].map((issue) => issue.key.split('-')[0])),
    ].sort();
    const projects = projectKeys.map((key, index) => {
      const named = [...issues.values()].find((issue) =>
        issue.key.startsWith(`${key}-`),
      )?.fields.project as { name?: string } | undefined;
      return { id: String(10000 + index), key, name: named?.name ?? key };
    });
    // The fake's own releases, one of them out; the demo's issues ship in 4.1
    // and 4.2. Each has the day the demo gave the release of its name (4.1
    // shipped five days ago, 4.2 in ten, 4.3 in forty), so the Releases
    // page and its calendar show what the demo alone does.
    type Dated = Record<string, { name: string; releaseDate?: string }[]>;
    const days = new Map<string, string>();
    for (const list of [
      setting<Dated>('jira.versions', {}),
      setting<Dated>('jira.releasedVersions', {}),
    ])
      for (const [key, dated] of Object.entries(list))
        for (const one of dated)
          if (one.releaseDate) days.set(`${key}:${one.name}`, one.releaseDate);
    const versions = new Map<string, Version[]>(
      projects.map((project) => [
        project.key,
        [
          { id: '10200', name: '4.1', released: true },
          { id: '10201', name: '4.2', released: false },
          { id: '10202', name: '4.3', released: false },
        ].map((version) => {
          const releaseDate = days.get(`${project.key}:${version.name}`);
          return {
            ...version,
            archived: false,
            projectId: Number(project.id),
            ...(releaseDate && { releaseDate }),
          };
        }),
      ]),
    );

    return {
      me,
      users,
      issues,
      statuses,
      priorities: setting('jira.priorities', []),
      issueTypes: setting('jira.issueTypes', {}),
      projects,
      versions,
      linkTypes: [
        { name: 'Blocks', inward: 'is blocked by', outward: 'blocks' },
        { name: 'Relates', inward: 'relates to', outward: 'relates to' },
      ],
      links: [],
      deletedWorklogs: [],
      worklogsInline: 20,
      changelogInline: 100,
      screens: new Map(),
      next: { id: 30000 },
      now: () => Date.now(),
    };
  } finally {
    db.close();
  }
}

/** A new id, as Jira gives them: numeric, unique on the site. */
export const nextId = (state: State) => String(state.next.id++);

/** Jira's time format for an instant. */
export const jiraTime = iso;

/**
 * The key Jira gives the next issue created in `project`: one past the
 * project's highest number, as the fake's create does.
 */
export function nextIssueKey(state: State, project: string): string {
  const number =
    Math.max(
      0,
      ...[...state.issues.keys()]
        .filter((key) => key.startsWith(`${project}-`))
        .map((key) => Number(key.split('-')[1])),
    ) + 1;
  return `${project}-${number}`;
}
