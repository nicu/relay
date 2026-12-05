import { vi } from 'vitest';
import { fakeJira, refused } from './issue-data-harness';

// Jira with a clock, for what a sync asks by time: each issue's changelog and
// comments, a search index that can lag, and dates read in a profile's zone.

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

interface Change {
  id: string;
  /** When it happened. */
  at: number;
  by: string;
  field?: string;
  from?: string | null;
  to?: string | null;
  comment?: unknown;
  /** When search shows it. */
  seenAt: number;
}

interface Stored {
  id: string;
  key: string;
  created: number;
  assignee: string | null;
  reporter: string;
  watchers: Set<string>;
  links: string[];
  description?: unknown;
  changes: Change[];
}

const iso = (at: number) => new Date(at).toISOString();
const person = (id: string | null) =>
  id ? { accountId: id, displayName: id } : null;

export function clockedJira({
  me = 'me',
  /** The profile's time zone, hours ahead of this machine's. */
  zone = 0,
  /** Refuses dates given in milliseconds. */
  quotedOnly = false,
} = {}) {
  const jira = fakeJira();
  const stored = new Map<string, Stored>();
  const searches: { jql: string; keys: string[] }[] = [];
  let serial = 0;

  /** The issue as search shows it now. */
  const seen = (issue: Stored) => {
    const now = Date.now();
    const changes = issue.changes.filter((change) => change.seenAt <= now);
    const last = (field: string) =>
      changes.filter((change) => change.field === field).at(-1);
    const assigned = last('assignee');
    return {
      issue,
      changes,
      updated: Math.max(issue.created, ...changes.map((change) => change.at)),
      assignee: assigned ? (assigned.to ?? null) : issue.assignee,
      status: last('status')?.to ?? '1',
      wasMine: changes.some(
        (change) => change.field === 'assignee' && change.from === me,
      ),
    };
  };
  type Seen = ReturnType<typeof seen>;

  const dto = ({ issue, changes, updated, assignee, status }: Seen) => {
    const comments = changes
      .filter((change) => change.comment)
      .map((change) => ({
        id: change.id,
        author: person(change.by),
        created: iso(change.at),
        updated: iso(change.at),
        body: change.comment,
      }));
    return {
      id: issue.id,
      key: issue.key,
      fields: {
        summary: issue.key,
        status: statusOf(status),
        issuetype: { name: 'Task' },
        project: { key: issue.key.split('-')[0] },
        created: iso(issue.created),
        updated: iso(updated),
        assignee: person(assignee),
        reporter: person(issue.reporter),
        description: issue.description,
        issuelinks: issue.links.flatMap((key) => {
          const other = stored.get(key);
          if (!other) return [];
          return [
            {
              type: { name: 'Blocks', inward: 'blocked by', outward: 'blocks' },
              inwardIssue: {
                key,
                fields: { status: statusOf(seen(other).status) },
              },
            },
          ];
        }),
        comment: { comments, total: comments.length },
      },
      changelog: {
        // Newest first, as Jira lists them.
        histories: changes
          .filter((change) => change.field)
          .reverse()
          .map((change) => ({
            id: change.id,
            author: person(change.by),
            created: iso(change.at),
            items: [
              {
                field: change.field,
                from: change.from,
                to: change.to,
                fromString: change.from,
                toString: change.to,
              },
            ],
          })),
      },
    };
  };

  /** `updated >= …` as Jira reads it; none without one. */
  const floorIn = (jql: string) => {
    const exact = /updated >= (\d+)\b/.exec(jql);
    if (exact) {
      if (quotedOnly) throw refused(400, 'Not a date');
      return Number(exact[1]);
    }
    const quoted = /updated >= "(\d+)\/(\d+)\/(\d+) (\d+):(\d+)"/.exec(jql);
    if (!quoted) return 0;
    const [, y, m, d, h, min] = quoted.map(Number);
    return new Date(y, m - 1, d, h, min).getTime() - zone * HOUR;
  };

  const find = (jql: string) => {
    const updatedBy = /updatedBy\("([^"]+)", "([^"]+)"\)/.exec(jql);
    if (updatedBy && !/^\d{4}\/\d\d\/\d\d$/.test(updatedBy[2]))
      throw refused(400, 'updatedBy takes a day');
    // The weeks' worklog search (worklogs.ts) finds none here; the involved
    // set's `worklogAuthor = currentUser()` is one of its clauses.
    if (jql.includes('worklogDate')) return [];
    const floor = floorIn(jql);
    // A quoted floor widens what isn't done: none here is.
    const open = jql.includes('statusCategory != Done OR updated >= "');
    const named = /^key in \(([^)]*)\)/.exec(jql)?.[1].split(',');
    const gone = named?.find((key) => !stored.has(key.trim()));
    if (gone) throw refused(400, `${gone} does not exist`);
    const keys = named?.map((key) => key.trim());

    return [...stored.values()].map(seen).filter((view) => {
      const { issue, updated, assignee, wasMine, changes } = view;
      if (issue.created > Date.now()) return false;
      if (!open && updated < floor) return false;
      if (keys) return keys.includes(issue.key);
      if (jql.includes('~ currentUser()'))
        return JSON.stringify([
          issue.description,
          changes.map((change) => change.comment),
        ]).includes(`"id":"${me}"`);
      if (updatedBy) {
        const [y, m, d] = updatedBy[2].split('/').map(Number);
        const day = new Date(y, m - 1, d).getTime() - zone * HOUR;
        return (
          changes.some((change) => change.by === me && change.at >= day) ||
          issue.watchers.has(me) ||
          issue.reporter === me
        );
      }
      if (jql.startsWith('assignee = currentUser() AND'))
        return assignee === me;
      if (jql.includes('currentUser()'))
        return (
          assignee === me ||
          issue.reporter === me ||
          issue.watchers.has(me) ||
          wasMine
        );
      return false;
    });
  };

  jira.answers.search = (jql) => {
    const found = find(jql).sort((a, b) => b.updated - a.updated);
    searches.push({ jql, keys: found.map((view) => view.issue.key) });
    return found.map(dto) as never;
  };
  jira.answers.bulk = (keys) =>
    keys.flatMap((key) => {
      const issue = stored.get(key);
      return issue ? [dto(seen(issue))] : [];
    }) as never;
  const getComments = vi.fn(async () => ({ comments: [] }));
  Object.assign(jira.client, { issueComments: { getComments } });

  const change = (
    key: string,
    by: string,
    what: Omit<Change, 'id' | 'at' | 'by' | 'seenAt'>,
    { at = Date.now(), lag = 0 } = {},
  ) => {
    const id = String(++serial);
    stored.get(key)?.changes.push({ id, at, by, seenAt: at + lag, ...what });
    return id;
  };

  return {
    ...jira,
    searches,
    getComments,
    add(key: string, issue: Partial<Omit<Stored, 'key' | 'changes'>> = {}) {
      stored.set(key, {
        id: String(1000 + stored.size),
        key,
        created: Date.now() - 5 * 24 * HOUR,
        assignee: null,
        reporter: 'ana',
        watchers: new Set(),
        links: [],
        changes: [],
        ...issue,
      });
    },
    remove: (key: string) => void stored.delete(key),
    watch: (key: string) => void stored.get(key)?.watchers.add(me),
    unwatch: (key: string) => void stored.get(key)?.watchers.delete(me),
    /** A status move; its event's id. */
    move(key: string, to: string, opts?: { at?: number; lag?: number }) {
      const issue = stored.get(key);
      const from = issue?.changes
        .filter((c) => c.field === 'status')
        .at(-1)?.to;
      return `h:${change(key, 'ana', { field: 'status', from: from ?? '1', to }, opts)}:status`;
    },
    assign(key: string, to: string | null, opts?: { at?: number }) {
      const issue = stored.get(key);
      const from = issue ? seen(issue).assignee : null;
      return `h:${change(key, 'ana', { field: 'assignee', from, to }, opts)}:assignee`;
    },
    comment(
      key: string,
      { by = 'ana', mentions = false, at = Date.now(), lag = 0 } = {},
    ) {
      const body = mentionDoc(mentions ? me : undefined);
      return `c:${change(key, by, { comment: body }, { at, lag })}`;
    },
    /** The description rewritten, @mentioning the user. */
    describe(key: string) {
      const issue = stored.get(key);
      if (issue) issue.description = mentionDoc(me);
      return `h:${change(key, 'ana', { field: 'description', from: '', to: `[~accountid:${me}] look` })}:description`;
    },
  };
}

function mentionDoc(id?: string) {
  const text = { type: 'text', text: 'Look at this' };
  const content = id ? [{ type: 'mention', attrs: { id } }, text] : [text];
  return { type: 'doc', content: [{ type: 'paragraph', content }] };
}

function statusOf(id: string) {
  const category = id === '3' ? 'done' : id === '2' ? 'indeterminate' : 'new';
  return { id, name: `Status ${id}`, statusCategory: { key: category } };
}
