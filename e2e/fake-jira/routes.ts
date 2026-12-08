// The fake Jira's routes: REST v3 paths jira.js sends (node_modules/jira.js
// src/cloud/api), answered in the shapes the app's readers take
// (src/main/jira/). Writes change the state and leave a changelog entry, as
// Jira does, so the refresh after a push reads them back.

import { runJql, Unsupported } from './jql';
import { HttpError, jiraError } from './errors';
import {
  jiraTime,
  nextId,
  type Comment,
  type Development,
  type HistoryItem,
  type Issue,
  type State,
  type User,
  nextIssueKey,
} from './state';

export interface Context {
  state: State;
  origin: string;
  params: string[];
  query: URLSearchParams;
  body: unknown;
  raw: Buffer;
  contentType: string;
  /** The request's headers, by lower-case name. */
  headers: Record<string, string>;
}

export interface Answer {
  status?: number;
  body?: unknown;
  file?: { type: string; content: Buffer };
}

export interface Route {
  method: string;
  path: RegExp;
  handle: (context: Context) => Answer | Promise<Answer>;
}

/** Jira Cloud's REST API, as the fake serves it. */
export const API = '/rest/api/3';
const KEY = '([^/]+)';
const route = (
  method: string,
  path: string,
  handle: Route['handle'],
): Route => ({
  method,
  path: new RegExp(
    `^${path.replaceAll('{key}', KEY).replaceAll('{id}', '([^/]+)')}$`,
  ),
  handle,
});

type Fields = Record<string, unknown>;

/** The files Jira makes a thumbnail of: still images. */
const THUMBNAIL_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/gif',
  'image/webp',
]);

const notFound = () =>
  jiraError(404, [
    'Issue does not exist or you do not have permission to see it.',
  ]);

function issueOf(state: State, keyOrId: string) {
  const issue =
    state.issues.get(keyOrId) ??
    [...state.issues.values()].find((one) => one.id === keyOrId);
  if (!issue) throw notFound();
  return issue;
}

const userJson = (user: User | null | undefined) =>
  user
    ? {
        accountId: user.accountId,
        displayName: user.displayName,
        active: true,
        accountType: 'atlassian',
      }
    : null;

const commentJson = (comment: Comment) => ({
  id: comment.id,
  author: userJson(comment.author),
  updateAuthor: userJson(comment.author),
  body: comment.body,
  created: comment.created,
  updated: comment.updated,
  jsdPublic: true,
});

const page = <T>(values: T[], name: string) => ({
  startAt: 0,
  maxResults: Math.max(values.length, 50),
  total: values.length,
  [name]: values,
});

/** The issue's links, each with the other side, as `issuelinks` holds them. */
function linksOf(state: State, issue: Issue) {
  const brief = (key: string) => {
    const other = state.issues.get(key);
    return {
      id: other?.id,
      key,
      fields: {
        summary: other?.fields.summary,
        status: other?.fields.status,
        issuetype: other?.fields.issuetype,
      },
    };
  };
  return state.links.flatMap<object>((link) =>
    link.outwardIssue === issue.key
      ? [{ id: link.id, type: link.type, inwardIssue: brief(link.inwardIssue) }]
      : link.inwardIssue === issue.key
        ? [
            {
              id: link.id,
              type: link.type,
              outwardIssue: brief(link.outwardIssue),
            },
          ]
        : [],
  );
}

const worklogJson = (worklog: Issue['worklogs'][number]) => ({
  ...worklog,
  author: userJson(worklog.author),
  updateAuthor: userJson(worklog.author),
  created: worklog.updated,
  timeSpent: `${Math.round(worklog.timeSpentSeconds / 60)}m`,
});

/** Every field the issue has, its parts kept apart put back in. */
function allFields(state: State, origin: string, issue: Issue): Fields {
  return {
    ...issue.fields,
    issuelinks: linksOf(state, issue),
    watches: { isWatching: issue.watching, watchCount: issue.watching ? 1 : 0 },
    comment: page(issue.comments.map(commentJson), 'comments'),
    // The first few inline, and how many there are.
    worklog: {
      startAt: 0,
      maxResults: state.worklogsInline,
      total: issue.worklogs.length,
      worklogs: issue.worklogs.slice(0, state.worklogsInline).map(worklogJson),
    },
    attachment: issue.attachments.map((file) => ({
      id: file.id,
      filename: file.filename,
      mimeType: file.mimeType,
      size: file.size,
      author: userJson(file.author),
      created: file.created,
      content: `${origin}${API}/attachment/content/${file.id}`,
    })),
  };
}

/** The transitions the issue has from its status: one to each other status. */
function transitionsOf(state: State, issue: Issue, withFields: boolean) {
  const project = (issue.fields.project as { key: string }).key;
  const current = (issue.fields.status as { id: string }).id;
  return (state.statuses.get(project) ?? [])
    .filter((status) => status.id !== current)
    .map((status) => {
      const screen = state.screens.get(status.id);
      return {
        id: `to-${status.id}`,
        name: status.name,
        to: {
          id: status.id,
          name: status.name,
          statusCategory: { key: status.category },
        },
        hasScreen: !!screen,
        isGlobal: true,
        isInitial: false,
        isAvailable: true,
        isConditional: false,
        isLooped: false,
        ...(withFields ? { fields: screen ?? {} } : {}),
      };
    });
}

/** The issue as a read returns it: the fields asked for, and the expansions. */
function issueJson(
  state: State,
  origin: string,
  issue: Issue,
  asked: string[] | null,
  expand: string[],
) {
  const all = allFields(state, origin, issue);
  const wanted =
    !asked || asked.some((name) => name === '*all' || name === '*navigable')
      ? Object.keys(all)
      : asked;
  const fields: Fields = {};
  for (const name of wanted)
    if (!name.startsWith('-') && name in all) fields[name] = all[name];
  return {
    id: issue.id,
    key: issue.key,
    self: `${origin}${API}/issue/${issue.id}`,
    fields,
    ...(expand.includes('changelog')
      ? {
          changelog: {
            startAt: 0,
            maxResults: state.changelogInline,
            total: issue.histories.length,
            histories: issue.histories
              .slice(-state.changelogInline)
              .map((history) => historyJson(history)),
          },
        }
      : {}),
    ...(expand.includes('transitions')
      ? { transitions: transitionsOf(state, issue, false) }
      : {}),
  };
}

const historyJson = (history: Issue['histories'][number]) => ({
  ...history,
  author: userJson(history.author),
});

const list = (value: string | null | undefined) =>
  value ? value.split(',').filter(Boolean) : [];

/** A change Jira records: `updated` moves, and the changelog says who did what. */
function record(state: State, issue: Issue, items: HistoryItem[]) {
  const now = state.now();
  issue.fields.updated = jiraTime(now);
  if (items.length)
    issue.histories.push({
      id: nextId(state),
      author: state.me,
      created: jiraTime(now),
      items,
    });
}

const item = (
  fieldId: string,
  field: string,
  from: { id?: string | null; text?: string | null },
  to: { id?: string | null; text?: string | null },
): HistoryItem => ({
  field,
  fieldId,
  from: from.id ?? null,
  fromString: from.text ?? null,
  to: to.id ?? null,
  toString: to.text ?? null,
});

function person(state: State, value: unknown, field: string) {
  if (value === null) return null;
  const id = (value as { accountId?: string | null } | undefined)?.accountId;
  if (id === null) return null;
  const user = id ? state.users.get(id) : undefined;
  if (!user)
    throw jiraError(400, [], { [field]: `User '${id}' does not exist.` });
  return user;
}

function setAssignee(state: State, issue: Issue, user: User | null) {
  const before = issue.fields.assignee as User | null;
  issue.fields.assignee = userJson(user);
  record(state, issue, [
    item(
      'assignee',
      'assignee',
      { id: before?.accountId, text: before?.displayName },
      { id: user?.accountId, text: user?.displayName },
    ),
  ]);
}

/** A field as `PUT /issue` sets it, in Jira's stored shape; refuses what Jira would. */
function setField(state: State, issue: Issue, id: string, value: unknown) {
  const fields = issue.fields;
  const project = (fields.project as { key: string }).key;
  const before = fields[id];
  const text = (v: unknown) =>
    v === null || v === undefined
      ? null
      : typeof v === 'string'
        ? v
        : JSON.stringify(v);
  switch (id) {
    case 'summary':
      if (typeof value !== 'string' || !value.trim())
        throw jiraError(400, [], {
          summary: 'You must specify a summary of the issue.',
        });
      fields.summary = value;
      break;
    case 'description':
    case 'environment':
      fields[id] = value;
      break;
    case 'duedate':
    case 'labels':
      fields[id] = value;
      break;
    case 'priority': {
      const wanted = (value as { id?: string } | null)?.id;
      const priority = state.priorities.find((one) => one.id === wanted);
      if (!priority)
        throw jiraError(400, [], {
          priority: `Priority with id '${wanted}' does not exist.`,
        });
      fields.priority = { id: priority.id, name: priority.name };
      break;
    }
    case 'fixVersions': {
      if (!Array.isArray(value))
        throw jiraError(400, [], {
          fixVersions: 'Fix versions must be a list.',
        });
      const known = state.versions.get(project) ?? [];
      fields.fixVersions = value.map((entry) => {
        const { id: versionId, ...rest } = entry as { id?: unknown };
        const version = known.find((one) => one.id === versionId);
        // Jira takes `{ id }`: anything else is refused.
        if (!version || Object.keys(rest).length)
          throw jiraError(400, [], {
            fixVersions: `Version id '${String(versionId ?? JSON.stringify(entry))}' is not valid`,
          });
        return {
          id: version.id,
          name: version.name,
          released: version.released,
          archived: version.archived,
          self: '',
        };
      });
      break;
    }
    case 'parent': {
      const key = (value as { key?: string } | null)?.key;
      if (!key) {
        fields.parent = undefined;
        break;
      }
      const parent = issueOf(state, key);
      fields.parent = {
        id: parent.id,
        key: parent.key,
        fields: {
          summary: parent.fields.summary,
          status: parent.fields.status,
          issuetype: {
            ...(parent.fields.issuetype as object),
            hierarchyLevel: 1,
          },
        },
      };
      break;
    }
    case 'reporter':
      fields.reporter = userJson(person(state, value, 'reporter'));
      break;
    case 'assignee':
      fields.assignee = userJson(person(state, value, 'assignee'));
      break;
    default:
      throw jiraError(400, [], {
        [id]: `Field '${id}' cannot be set. It is not on the appropriate screen, or unknown.`,
      });
  }
  return item(id, id, { text: text(before) }, { text: text(fields[id]) });
}

/** A comment the user adds, as Jira stores it. */
function addComment(state: State, issue: Issue, body: unknown): Comment {
  if (!body || typeof body !== 'object')
    throw jiraError(400, [], { comment: 'Comment body can not be empty!' });
  const now = jiraTime(state.now());
  const comment = {
    id: nextId(state),
    author: state.me,
    body,
    created: now,
    updated: now,
  };
  issue.comments.push(comment);
  record(state, issue, []);
  return comment;
}

/** `timeSpent` as text, the way a move's worklog carries it. */
function seconds(timeSpent: unknown) {
  const units: Record<string, number> = {
    w: 144_000,
    d: 28_800,
    h: 3600,
    m: 60,
  };
  let total = 0;
  for (const [, n, unit] of String(timeSpent).matchAll(
    /(\d+(?:\.\d+)?)([wdhm])/g,
  ))
    total += Number(n) * units[unit];
  return Math.round(total);
}

function addWorklog(
  state: State,
  issue: Issue,
  body: {
    started?: string;
    timeSpentSeconds?: number;
    timeSpent?: string;
    comment?: unknown;
  },
) {
  const spent = body.timeSpentSeconds ?? seconds(body.timeSpent);
  if (!spent || !body.started)
    throw jiraError(400, [], {
      timeLogged: 'You must indicate the time spent working.',
    });
  const worklog = {
    id: nextId(state),
    issueId: issue.id,
    author: state.me,
    started: body.started,
    timeSpentSeconds: spent,
    ...(body.comment ? { comment: body.comment } : {}),
    updated: jiraTime(state.now()),
  };
  issue.worklogs.push(worklog);
  record(state, issue, [
    item('timespent', 'timespent', {}, { text: String(spent) }),
  ]);
  return worklog;
}

/** `GET /worklog/updated` or `/deleted`: the ids changed since, oldest first. */
function changedWorklogs(since: number, all: { id: string; at: number }[]) {
  const values = all
    .filter((one) => one.at >= since)
    .sort((a, b) => a.at - b.at)
    .map((one) => ({ worklogId: Number(one.id), updatedTime: one.at }));
  return {
    body: {
      values,
      since,
      until: values.at(-1)?.updatedTime ?? since,
      lastPage: true,
    },
  };
}

/** `POST /issue/{key}/transitions`: the move, with what its screen asks for. */
function transition(state: State, issue: Issue, body: Fields) {
  const wanted = (body.transition as { id?: string } | undefined)?.id;
  const offered = transitionsOf(state, issue, true).find(
    (one) => one.id === wanted,
  );
  if (!offered)
    throw jiraError(400, [
      `Transition id '${wanted}' is not valid for this issue.`,
    ]);
  const fields = (body.fields ?? {}) as Fields;
  const update = (body.update ?? {}) as Record<string, { add?: unknown }[]>;
  const screen = offered.fields ?? {};
  const missing: Record<string, string> = {};
  for (const [id, field] of Object.entries(screen)) {
    if (!field.required || field.hasDefaultValue) continue;
    const given = id in fields || (update[id] ?? []).length > 0;
    if (!given) missing[id] = `${field.name} is required.`;
  }
  if (Object.keys(missing).length) throw jiraError(400, [], missing);
  for (const id of Object.keys(fields))
    if (!(id in screen))
      throw jiraError(400, [], {
        [id]: `Field '${id}' cannot be set. It is not on the appropriate screen, or unknown.`,
      });

  const before = issue.fields.status as { id: string; name: string };
  issue.fields.status = offered.to;
  for (const [id, value] of Object.entries(fields)) {
    const field = screen[id];
    const option = field?.allowedValues?.find(
      (one) => one.id === (value as { id?: string }).id,
    );
    issue.fields[id] = option ?? value;
  }
  if (offered.to.statusCategory.key === 'done')
    issue.fields.resolutiondate = jiraTime(state.now());
  else delete issue.fields.resolutiondate;
  record(state, issue, [
    item(
      'status',
      'status',
      { id: before.id, text: before.name },
      { id: offered.to.id, text: offered.to.name },
    ),
  ]);
  for (const add of update.comment ?? [])
    addComment(state, issue, (add.add as { body?: unknown }).body);
  for (const add of update.worklog ?? [])
    addWorklog(state, issue, add.add as Parameters<typeof addWorklog>[2]);
}

/** `POST /issue`: a new issue, keyed after the project's last. */
function createIssue(state: State, body: Fields) {
  const fields = (body.fields ?? {}) as Fields;
  const project = (fields.project as { key?: string } | undefined)?.key ?? '';
  const workflow = state.statuses.get(project);
  if (!workflow)
    throw jiraError(400, [], { project: 'Specify a valid project ID or key' });
  const typeId = (fields.issuetype as { id?: string } | undefined)?.id;
  const type = (state.issueTypes[project] ?? []).find(
    (one) => one.id === typeId,
  );
  if (!type) throw jiraError(400, [], { issuetype: 'Specify an issue type' });
  const now = jiraTime(state.now());
  const first = workflow[0];
  const issue: Issue = {
    id: nextId(state),
    key: nextIssueKey(state, project),
    fields: {
      summary: '',
      status: {
        id: first.id,
        name: first.name,
        statusCategory: { key: first.category },
      },
      issuetype: { id: type.id, name: type.name, subtask: type.subtask },
      project: state.projects.find((one) => one.key === project),
      reporter: userJson(state.me),
      assignee: null,
      priority: state.priorities.find((one) => one.name === 'Medium') ?? null,
      labels: [],
      fixVersions: [],
      components: [],
      subtasks: [],
      issuelinks: [],
      created: now,
      updated: now,
    },
    comments: [],
    worklogs: [],
    attachments: [],
    histories: [],
    watching: true,
    development: null,
  };
  for (const [id, value] of Object.entries(fields)) {
    if (id === 'project' || id === 'issuetype') continue;
    setField(state, issue, id, value);
  }
  // No assignee named: the project's default, as Jira (its lead, the user).
  if (!('assignee' in fields)) issue.fields.assignee = userJson(state.me);
  issue.fields.created = now;
  issue.fields.updated = now;
  state.issues.set(issue.key, issue);
  return issue;
}

const requireBody = (body: unknown): Fields => {
  if (!body || typeof body !== 'object')
    throw jiraError(400, ['No content to map']);
  return body as Fields;
};

/** The fields a request names: `fields` repeated or comma-joined. */
const askedFields = (query: URLSearchParams) =>
  query.has('fields') ? query.getAll('fields').flatMap(list) : null;

export const routes: Route[] = [
  route('GET', `${API}/myself`, ({ state }) => ({
    body: {
      ...userJson(state.me),
      emailAddress: state.me.emailAddress,
      timeZone: 'UTC',
    },
  })),

  // Search: the app's JQL only (jql.ts), paged by a token.
  route('GET', `${API}/search/jql`, ({ state, origin, query }) => {
    const found = runJql(state, query.get('jql') ?? '', state.now());
    const start = Number(query.get('nextPageToken') ?? 0);
    const size = Number(query.get('maxResults') ?? 50);
    const shown = found.slice(start, start + size);
    const more = start + size < found.length;
    return {
      body: {
        issues: shown.map((issue) =>
          issueJson(
            state,
            origin,
            issue,
            askedFields(query),
            list(query.get('expand')),
          ),
        ),
        isLast: !more,
        ...(more ? { nextPageToken: String(start + size) } : {}),
      },
    };
  }),

  // Whole changelogs, every issue on one page (the app pages by token).
  route('POST', `${API}/changelog/bulkfetch`, ({ state, body }) => {
    const { issueIdsOrKeys = [], fieldIds } = requireBody(body) as {
      issueIdsOrKeys?: string[];
      fieldIds?: string[];
    };
    const issueChangeLogs = issueIdsOrKeys.flatMap((idOrKey) => {
      const issue =
        state.issues.get(idOrKey) ??
        [...state.issues.values()].find((one) => one.id === idOrKey);
      if (!issue) return [];
      const changeHistories = issue.histories
        .map((history) => ({
          ...historyJson(history),
          items: history.items.filter(
            (item) => !fieldIds || fieldIds.includes(item.fieldId),
          ),
        }))
        .filter((history) => history.items.length > 0);
      return [{ issueId: issue.id, changeHistories }];
    });
    return { body: { issueChangeLogs } };
  }),

  route('POST', `${API}/issue/bulkfetch`, ({ state, origin, body }) => {
    const {
      issueIdsOrKeys = [],
      fields,
      expand,
    } = requireBody(body) as {
      issueIdsOrKeys?: string[];
      fields?: string[];
      expand?: string[] | string;
    };
    const issues: unknown[] = [];
    const issueErrors: unknown[] = [];
    for (const key of issueIdsOrKeys) {
      const issue =
        state.issues.get(key) ??
        [...state.issues.values()].find((one) => one.id === key);
      if (issue)
        issues.push(
          issueJson(
            state,
            origin,
            issue,
            fields ?? null,
            Array.isArray(expand) ? expand : list(expand),
          ),
        );
      else
        issueErrors.push({
          issueIdsOrKeys: [key],
          errorMessages: ['Issue not found'],
        });
    }
    return { body: { expand: '', issues, issueErrors } };
  }),

  route('POST', `${API}/issue`, ({ state, origin, body }) => {
    const issue = createIssue(state, requireBody(body));
    return {
      status: 201,
      body: {
        id: issue.id,
        key: issue.key,
        self: `${origin}${API}/issue/${issue.id}`,
      },
    };
  }),

  route(
    'GET',
    `${API}/issue/createmeta/{key}/issuetypes`,
    ({ state, params }) => {
      const types = state.issueTypes[params[0]];
      if (!types) throw jiraError(404, ['No project could be found with key.']);
      return {
        body: {
          maxResults: 50,
          startAt: 0,
          total: types.length,
          issueTypes: types.map((type) => ({ ...type, description: '' })),
        },
      };
    },
  ),

  route('GET', `${API}/issue/{key}`, ({ state, origin, params, query }) => ({
    body: issueJson(
      state,
      origin,
      issueOf(state, params[0]),
      askedFields(query),
      list(query.get('expand')),
    ),
  })),

  route('PUT', `${API}/issue/{key}`, ({ state, params, body }) => {
    const issue = issueOf(state, params[0]);
    const { fields = {}, update = {} } = requireBody(body) as {
      fields?: Fields;
      update?: Record<string, { set?: unknown }[]>;
    };
    // All or nothing, as Jira: check every field on a copy first.
    const trial = structuredClone(issue);
    const items = Object.entries(fields).map(([id, value]) =>
      setField(state, trial, id, value),
    );
    for (const [id, operations] of Object.entries(update))
      for (const operation of operations) {
        if (!('set' in operation))
          throw jiraError(400, [], { [id]: 'The fake sets fields only.' });
        items.push(setField(state, trial, id, operation.set));
      }
    issue.fields = trial.fields;
    record(state, issue, items);
    return {};
  }),

  route('PUT', `${API}/issue/{key}/assignee`, ({ state, params, body }) => {
    const issue = issueOf(state, params[0]);
    setAssignee(state, issue, person(state, requireBody(body), 'assignee'));
    return {};
  }),

  route('GET', `${API}/issue/{key}/transitions`, ({ state, params, query }) => {
    const issue = issueOf(state, params[0]);
    const withFields = list(query.get('expand')).includes('transitions.fields');
    const only = query.get('transitionId');
    return {
      body: {
        expand: 'transitions',
        transitions: transitionsOf(state, issue, withFields).filter(
          (one) => !only || one.id === only,
        ),
      },
    };
  }),

  route('POST', `${API}/issue/{key}/transitions`, ({ state, params, body }) => {
    transition(state, issueOf(state, params[0]), requireBody(body));
    return {};
  }),

  route('GET', `${API}/issue/{key}/comment`, ({ state, params, query }) => {
    const issue = issueOf(state, params[0]);
    const newest = query.get('orderBy') === '-created';
    const all = [...issue.comments].sort(
      (a, b) => Date.parse(a.created) - Date.parse(b.created),
    );
    if (newest) all.reverse();
    const startAt = Number(query.get('startAt') ?? 0);
    const max = Number(query.get('maxResults') ?? 50);
    return {
      body: {
        startAt,
        maxResults: max,
        total: all.length,
        comments: all.slice(startAt, startAt + max).map(commentJson),
      },
    };
  }),

  route('POST', `${API}/issue/{key}/comment`, ({ state, params, body }) => {
    const issue = issueOf(state, params[0]);
    return {
      status: 201,
      body: commentJson(addComment(state, issue, requireBody(body).body)),
    };
  }),

  route('PUT', `${API}/issue/{key}/comment/{id}`, ({ state, params, body }) => {
    const issue = issueOf(state, params[0]);
    const comment = issue.comments.find((one) => one.id === params[1]);
    if (!comment) throw jiraError(404, ['Can not find a comment for the id.']);
    const text = requireBody(body).body;
    if (!text || typeof text !== 'object')
      throw jiraError(400, [], { comment: 'Comment body can not be empty!' });
    comment.body = text;
    comment.updated = jiraTime(state.now());
    record(state, issue, []);
    return { body: commentJson(comment) };
  }),

  route('DELETE', `${API}/issue/{key}/comment/{id}`, ({ state, params }) => {
    const issue = issueOf(state, params[0]);
    const before = issue.comments.length;
    issue.comments = issue.comments.filter((one) => one.id !== params[1]);
    if (issue.comments.length === before)
      throw jiraError(404, ['Can not find a comment for the id.']);
    record(state, issue, []);
    return {};
  }),

  route('GET', `${API}/issue/{key}/worklog`, ({ state, params, query }) => {
    const issue = issueOf(state, params[0]);
    const after = Number(query.get('startedAfter') ?? -Infinity);
    const before = Number(query.get('startedBefore') ?? Infinity);
    const all = issue.worklogs.filter((worklog) => {
      const at = Date.parse(worklog.started);
      return at >= after && at < before;
    });
    const startAt = Number(query.get('startAt') ?? 0);
    const max = Number(query.get('maxResults') ?? 5000);
    return {
      body: {
        startAt,
        maxResults: max,
        total: all.length,
        worklogs: all.slice(startAt, startAt + max).map(worklogJson),
      },
    };
  }),

  route('POST', `${API}/issue/{key}/worklog`, ({ state, params, body }) => {
    const issue = issueOf(state, params[0]);
    return {
      status: 201,
      body: worklogJson(addWorklog(state, issue, requireBody(body))),
    };
  }),

  route('PUT', `${API}/issue/{key}/worklog/{id}`, ({ state, params, body }) => {
    const issue = issueOf(state, params[0]);
    const worklog = issue.worklogs.find((one) => one.id === params[1]);
    if (!worklog) throw jiraError(404, ['Cannot find worklog with id.']);
    const { started, timeSpentSeconds, comment } = requireBody(body) as {
      started?: string;
      timeSpentSeconds?: number;
      comment?: unknown;
    };
    if (started) worklog.started = started;
    if (timeSpentSeconds) worklog.timeSpentSeconds = timeSpentSeconds;
    if (comment !== undefined) worklog.comment = comment;
    worklog.updated = jiraTime(state.now());
    record(state, issue, []);
    return { body: worklogJson(worklog) };
  }),

  route('DELETE', `${API}/issue/{key}/worklog/{id}`, ({ state, params }) => {
    const issue = issueOf(state, params[0]);
    const before = issue.worklogs.length;
    issue.worklogs = issue.worklogs.filter((one) => one.id !== params[1]);
    if (issue.worklogs.length === before)
      throw jiraError(404, ['Cannot find worklog with id.']);
    state.deletedWorklogs.push({ id: params[1], at: state.now() });
    record(state, issue, []);
    return {};
  }),

  // What changed site-wide since a time (ms), one page; then the changed
  // ones in full. Jira leaves out the last minute; the fake doesn't, so a
  // flow needn't wait one out.
  route('GET', `${API}/worklog/updated`, ({ state, query }) =>
    changedWorklogs(
      Number(query.get('since') ?? 0),
      [...state.issues.values()].flatMap((issue) =>
        issue.worklogs.map((one) => ({
          id: one.id,
          at: Date.parse(one.updated),
        })),
      ),
    ),
  ),

  route('GET', `${API}/worklog/deleted`, ({ state, query }) =>
    changedWorklogs(Number(query.get('since') ?? 0), state.deletedWorklogs),
  ),

  route('POST', `${API}/worklog/list`, ({ state, body }) => {
    const { ids } = requireBody(body) as { ids?: (number | string)[] };
    if (!Array.isArray(ids) || ids.length > 1000)
      throw jiraError(400, ['Between 1 and 1000 worklog ids, please.']);
    const wanted = new Set(ids.map(String));
    return {
      body: [...state.issues.values()].flatMap((issue) =>
        issue.worklogs.filter((one) => wanted.has(one.id)).map(worklogJson),
      ),
    };
  }),

  // Links between issues, and their types.
  route('GET', `${API}/issueLinkType`, ({ state }) => ({
    body: {
      issueLinkTypes: state.linkTypes.map((type, index) => ({
        id: String(10000 + index),
        ...type,
      })),
    },
  })),

  route('POST', `${API}/issueLink`, ({ state, body }) => {
    const { type, inwardIssue, outwardIssue } = requireBody(body) as {
      type?: { name?: string };
      inwardIssue?: { key?: string };
      outwardIssue?: { key?: string };
    };
    const known = state.linkTypes.find((one) => one.name === type?.name);
    if (!known)
      throw jiraError(404, [
        `No issue link type with name '${type?.name}' found.`,
      ]);
    const inward = issueOf(state, inwardIssue?.key ?? '');
    const outward = issueOf(state, outwardIssue?.key ?? '');
    state.links.push({
      id: nextId(state),
      type: known,
      inwardIssue: inward.key,
      outwardIssue: outward.key,
    });
    record(state, inward, []);
    record(state, outward, []);
    return { status: 201 };
  }),

  route('DELETE', `${API}/issueLink/{id}`, ({ state, params }) => {
    const link = state.links.find((one) => one.id === params[0]);
    if (!link) throw jiraError(404, ['No issue link with id exists.']);
    state.links = state.links.filter((one) => one !== link);
    record(state, issueOf(state, link.inwardIssue), []);
    record(state, issueOf(state, link.outwardIssue), []);
    return {};
  }),

  // Files on an issue.
  route(
    'POST',
    `${API}/issue/{key}/attachments`,
    ({ state, origin, params, raw, contentType, headers }) => {
      // Jira refuses an upload without it (its XSRF check).
      if (headers['x-atlassian-token'] !== 'no-check')
        throw jiraError(403, ['XSRF check failed']);
      const issue = issueOf(state, params[0]);
      const boundary = /boundary=([^;]+)/.exec(contentType)?.[1];
      if (!boundary) throw jiraError(400, ['A multipart body, please.']);
      const parts = raw.toString('latin1').split(`--${boundary}`).slice(1, -1);
      const added = parts.map((part) => {
        const [head, ...rest] = part.split('\r\n\r\n');
        const filename = /filename="([^"]*)"/.exec(head)?.[1] ?? 'file';
        const mimeType =
          /content-type:\s*([^\r\n]+)/i.exec(head)?.[1] ??
          'application/octet-stream';
        const content = Buffer.from(
          rest.join('\r\n\r\n').replace(/\r\n$/, ''),
          'latin1',
        );
        const file = {
          id: nextId(state),
          filename,
          mimeType,
          size: content.length,
          author: state.me,
          created: jiraTime(state.now()),
          content,
        };
        issue.attachments.push(file);
        return file;
      });
      record(state, issue, []);
      return {
        body: added.map((file) => ({
          id: file.id,
          filename: file.filename,
          mimeType: file.mimeType,
          size: file.size,
          author: userJson(file.author),
          created: file.created,
          content: `${origin}${API}/attachment/content/${file.id}`,
        })),
      };
    },
  ),

  route('GET', `${API}/attachment/content/{id}`, ({ state, params }) => {
    for (const issue of state.issues.values()) {
      const file = issue.attachments.find((one) => one.id === params[0]);
      if (file) return { file: { type: file.mimeType, content: file.content } };
    }
    throw new HttpError(404, {
      errorMessages: ['The attachment does not exist.'],
      errors: {},
    });
  }),

  // A thumbnail: an image's own bytes (Jira scales it to fit the size asked,
  // which the app's tile does anyway). Anything else has none, and with
  // `fallbackToDefault=false` (all the app asks) Jira answers 404 rather
  // than its generic file icon.
  route(
    'GET',
    `${API}/attachment/thumbnail/{id}`,
    ({ state, params, query }) => {
      if (query.get('fallbackToDefault') !== 'false')
        throw new Unsupported(
          'The fake Jira draws no default thumbnail: ask with fallbackToDefault=false.',
        );
      for (const issue of state.issues.values()) {
        const file = issue.attachments.find((one) => one.id === params[0]);
        if (!file) continue;
        if (THUMBNAIL_TYPES.has(file.mimeType))
          return { file: { type: file.mimeType, content: file.content } };
        throw jiraError(404, ['The thumbnail does not exist.']);
      }
      throw jiraError(404, ['The attachment does not exist.']);
    },
  ),

  route('DELETE', `${API}/attachment/{id}`, ({ state, params }) => {
    for (const issue of state.issues.values()) {
      const before = issue.attachments.length;
      issue.attachments = issue.attachments.filter(
        (one) => one.id !== params[0],
      );
      if (issue.attachments.length < before) {
        record(state, issue, []);
        return {};
      }
    }
    throw jiraError(404, ['The attachment does not exist.']);
  }),

  // An issue's other pages: none in the demo.
  route('GET', `${API}/issue/{key}/remotelink`, ({ state, params }) => {
    issueOf(state, params[0]);
    return { body: [] };
  }),
  // Development, as GitHub reports it through Jira's dev-status API.
  route('GET', '/rest/dev-status/latest/issue/summary', ({ state, query }) => {
    const { development } = issueOf(state, query.get('issueId') ?? '');
    return {
      body: {
        errors: [],
        configErrors: [],
        summary: development ? devSummary(development) : {},
      },
    };
  }),
  route('GET', '/rest/dev-status/latest/issue/detail', ({ state, query }) => {
    const { development } = issueOf(state, query.get('issueId') ?? '');
    const dataType = query.get('dataType');
    if (query.get('applicationType') !== 'GitHub' || !development)
      return { body: { errors: [], detail: [] } };
    if (dataType === 'pullrequest' || dataType === 'repository')
      return {
        body: { errors: [], detail: [devDetail(development, dataType)] },
      };
    throw new Unsupported(`The fake has no dev-status ${dataType}.`);
  }),
  route('GET', `${API}/issue/{key}/editmeta`, ({ state, params }) => {
    issueOf(state, params[0]);
    return { body: { fields: {} } };
  }),

  // The site: its fields, projects, workflow, priorities, versions, people.
  route('GET', `${API}/field`, () => ({
    body: [
      ['summary', 'Summary', 'string'],
      ['description', 'Description', 'string'],
      ['status', 'Status', 'status'],
      ['assignee', 'Assignee', 'user'],
      ['reporter', 'Reporter', 'user'],
      ['priority', 'Priority', 'priority'],
      ['labels', 'Labels', 'array'],
      ['fixVersions', 'Fix versions', 'array'],
      ['duedate', 'Due date', 'date'],
      ['parent', 'Parent', 'issuelink'],
    ].map(([id, name, type]) => ({
      id,
      key: id,
      name,
      custom: false,
      orderable: true,
      navigable: true,
      searchable: true,
      clauseNames: [id],
      schema: { type, system: id },
    })),
  })),

  route('GET', `${API}/project/search`, ({ state }) => ({
    body: {
      startAt: 0,
      maxResults: 100,
      total: state.projects.length,
      isLast: true,
      values: state.projects.map((project) => ({
        ...project,
        projectTypeKey: 'software',
      })),
    },
  })),

  // A project's default assignee is its lead, the user (New issue's
  // Automatic; createIssue applies it).
  route('GET', `${API}/project/{key}`, ({ state, params }) => {
    const project = state.projects.find((one) => one.key === params[0]);
    if (!project) throw jiraError(404, ['No project could be found with key.']);
    return {
      body: {
        ...project,
        projectTypeKey: 'software',
        assigneeType: 'PROJECT_LEAD',
        lead: userJson(state.me),
      },
    };
  }),

  route('GET', `${API}/project/{key}/statuses`, ({ state, params }) => {
    const statuses = state.statuses.get(params[0]);
    if (!statuses)
      throw jiraError(404, ['No project could be found with key.']);
    return {
      body: (state.issueTypes[params[0]] ?? []).map((type) => ({
        id: type.id,
        name: type.name,
        subtask: type.subtask,
        statuses: statuses.map((status) => ({
          id: status.id,
          name: status.name,
          statusCategory: { key: status.category },
        })),
      })),
    };
  }),

  route('GET', `${API}/project/{key}/versions`, ({ state, params }) => {
    const versions = state.versions.get(params[0]);
    if (!versions)
      throw jiraError(404, ['No project could be found with key.']);
    return { body: versions };
  }),

  // The demo seeds no components: the project's are the ones its issues
  // name, without a lead.
  route('GET', `${API}/project/{key}/components`, ({ state, params }) => {
    if (!state.projects.some((project) => project.key === params[0]))
      throw jiraError(404, ['No project could be found with key.']);
    const names = new Set<string>();
    for (const issue of state.issues.values()) {
      if ((issue.fields.project as { key?: string }).key !== params[0])
        continue;
      for (const component of (issue.fields.components ?? []) as {
        name?: string;
      }[])
        if (component.name) names.add(component.name);
    }
    return {
      body: [...names].sort().map((name, index) => ({
        id: String(10500 + index),
        name,
        project: params[0],
        assigneeType: 'PROJECT_DEFAULT',
        isAssigneeTypeValid: false,
      })),
    };
  }),

  route('GET', `${API}/priority/search`, ({ state }) => ({
    body: {
      startAt: 0,
      maxResults: 100,
      total: state.priorities.length,
      isLast: true,
      values: state.priorities,
    },
  })),

  route('GET', `${API}/user/search`, ({ state, query }) => {
    const words = (query.get('query') ?? '').toLowerCase();
    return {
      body: [...state.users.values()]
        .filter(
          (user) =>
            !words ||
            user.displayName
              .toLowerCase()
              .split(/\s+/)
              .some((word) => word.startsWith(words)),
        )
        .map(userJson),
    };
  }),
];

/** `GET /issue/summary`'s sections: counts by instance type (GitHub only). */
function devSummary(dev: Development) {
  const section = (count: number) => ({
    overall: { count },
    byInstanceType: { GitHub: { count, name: 'GitHub' } },
  });
  return {
    branch: section(dev.branches.length),
    pullrequest: section(dev.pullRequests.length),
    repository: section(dev.commits.count > 0 ? 1 : 0),
    ...(dev.builds
      ? {
          build: {
            overall: {
              count: dev.builds.total,
              successfulBuildCount: dev.builds.passed,
              failedBuildCount: dev.builds.failed,
            },
          },
        }
      : {}),
  };
}

const PR_STATUS = {
  open: 'OPEN',
  merged: 'MERGED',
  declined: 'DECLINED',
  draft: 'DRAFT',
} as const;
const REVIEW = {
  approved: 'APPROVED',
  'changes-requested': 'NEEDS_WORK',
  pending: 'UNAPPROVED',
} as const;

/**
 * `GET /issue/detail`: the pull requests with their branches, or the
 * repository's commits (the latest, then older ones, one hour apart).
 */
function devDetail(dev: Development, dataType: 'pullrequest' | 'repository') {
  const repository = dev.branches[0]?.repo ?? 'repository';
  if (dataType === 'pullrequest')
    return {
      branches: dev.branches.map((branch) => ({
        name: branch.name,
        url: branch.url,
        repository: { name: branch.repo },
      })),
      pullRequests: dev.pullRequests.map((pr) => ({
        id: pr.id,
        name: pr.title,
        url: pr.url,
        status: PR_STATUS[pr.status],
        repositoryName: repository,
        reviewers: pr.review ? [{ status: REVIEW[pr.review] }] : [],
        ...(pr.updatedAt ? { lastUpdate: jiraTime(pr.updatedAt) } : {}),
      })),
    };
  const latest = dev.commits.latest;
  return {
    repositories: [
      {
        name: repository,
        commits: Array.from({ length: dev.commits.count }, (_, index) => {
          const id =
            index === 0 && latest
              ? latest.id
              : `${(latest?.id ?? 'c0ffee0').slice(0, 6)}${index}`;
          const at = (latest?.at ?? 0) - index * 3_600_000;
          return {
            id: `${id}${'0'.repeat(33)}`,
            displayId: id,
            ...(index === 0 && latest?.url ? { url: latest.url } : {}),
            authorTimestamp: jiraTime(at),
          };
        }),
      },
    ],
  };
}
