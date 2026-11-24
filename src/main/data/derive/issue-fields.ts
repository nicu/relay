// Deriving: what an issue's stored Jira payload means. Pure, no storage and no
// Jira, so queries, rules and plugins read a field the same way.

import { formatDuration } from '../../../shared/calendar';
import type {
  IssueDevelopment,
  RelatedIssue,
  StatusCategory,
} from '../../../shared/data/models';
import type { SyncMarkers } from '../../../shared/data/outbox';
import { isBlocksType, relationWords } from '../../../shared/issue-relations';
import type { IssueRow } from '../../db/issues';
import { openSprintOf } from '../../../shared/sprints';

export type Fields = Record<string, unknown>;

export const isObject = (value: unknown): value is Fields =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** The `fields` object of a raw Jira issue payload. */
export function rawFields(raw: unknown): Fields {
  return isObject(raw) && isObject(raw.fields) ? raw.fields : {};
}

export const nameOf = (value: unknown): string | undefined =>
  isObject(value) && typeof value.name === 'string' && value.name
    ? value.name
    : undefined;

export function assigneeOf(value: unknown, me: string | null) {
  if (!isObject(value) || typeof value.accountId !== 'string') return undefined;
  const avatars = isObject(value.avatarUrls) ? value.avatarUrls : {};
  const avatar = avatars['48x48'];
  return {
    id: value.accountId,
    name: typeof value.displayName === 'string' ? value.displayName : 'Unknown',
    avatarUrl: typeof avatar === 'string' ? avatar : undefined,
    isMe: me !== null && value.accountId === me,
  };
}

/** Atlassian's media store: where attachments and pasted images live. */
export const MEDIA_HOST = 'api.media.atlassian.com';

export const namesOf = (value: unknown): string[] =>
  (Array.isArray(value) ? value : []).flatMap((item) => nameOf(item) ?? []);

export const stringsOf = (value: unknown): string[] =>
  (Array.isArray(value) ? value : []).filter(
    (item): item is string => typeof item === 'string' && item !== '',
  );

/** A date field's day (`2026-11-14`), from a date or a date-time value. */
/** A Jira date-time as epoch ms. */
export const timeOf = (value: unknown): number | undefined => {
  const at = typeof value === 'string' ? Date.parse(value) : NaN;
  return Number.isFinite(at) ? at : undefined;
};

export const dayOf = (value: unknown): string | undefined =>
  typeof value === 'string' && /^\d{4}-\d{2}-\d{2}/.test(value)
    ? value.slice(0, 10)
    : undefined;

/** Story points, from whichever of the site's points fields has a value. */
export function pointsOf(
  fields: Fields,
  pointFields: string[],
): number | undefined {
  for (const field of pointFields) {
    const points = fields[field];
    if (typeof points === 'number' && Number.isFinite(points)) return points;
  }
  return undefined;
}

/** Story points ("3 points"), else the original estimate ("2h"). */
export function estimateOf(
  fields: Fields,
  pointFields: string[],
): string | undefined {
  const points = pointsOf(fields, pointFields);
  if (points !== undefined) {
    const shown = Number(points.toFixed(2));
    return `${shown} ${shown === 1 ? 'point' : 'points'}`;
  }
  const seconds = fields.timeoriginalestimate;
  return typeof seconds === 'number' && seconds > 0
    ? formatDuration(seconds)
    : undefined;
}

/** The open (else first listed) pull request's number, `#1493`. */
export function pullRequestOf(
  dev: IssueDevelopment | null,
): string | undefined {
  const pr =
    dev?.pullRequests.find((p) => p.status === 'open') ?? dev?.pullRequests[0];
  if (!pr) return undefined;
  return pr.id.startsWith('#') ? pr.id : `#${pr.id}`;
}

export const CATEGORIES: Record<string, StatusCategory> = {
  new: 'new',
  indeterminate: 'indeterminate',
  done: 'done',
};

/** A linked issue as Jira nests it (`{ key, fields: { summary, status, issuetype } }`). */
export function relatedRef(
  value: unknown,
  relation: string,
): RelatedIssue | null {
  if (!isObject(value) || typeof value.key !== 'string') return null;
  const fields = isObject(value.fields) ? value.fields : {};
  const status = isObject(fields.status) ? fields.status : {};
  const category = isObject(status.statusCategory)
    ? status.statusCategory.key
    : undefined;
  const type =
    isObject(fields.issuetype) && typeof fields.issuetype.name === 'string'
      ? fields.issuetype.name
      : undefined;
  return {
    key: value.key,
    summary: typeof fields.summary === 'string' ? fields.summary : '',
    type,
    status: {
      id: typeof status.id === 'string' ? status.id : '',
      name: typeof status.name === 'string' ? status.name : 'Unknown',
      category: CATEGORIES[String(category)] ?? 'indeterminate',
    },
    relation,
  };
}

/**
 * The parent (unless it's the epic, shown on its own), subtasks, then Jira
 * issue links worded from this issue's side. An issue the app holds shows
 * as stored (its status may have moved since this one was read); a link
 * not in Jira yet carries its sync marker.
 */
export function relatedOf(
  fields: Fields,
  {
    stored,
    markers,
  }: {
    stored: (key: string) => IssueRow | null;
    markers: Map<string, SyncMarkers>;
  },
): RelatedIssue[] {
  const related: RelatedIssue[] = [];
  const parent = fields.parent;
  const parentType =
    isObject(parent) &&
    isObject(parent.fields) &&
    isObject(parent.fields.issuetype)
      ? parent.fields.issuetype
      : {};
  if (parentType.hierarchyLevel !== 1 && parentType.name !== 'Epic') {
    const ref = relatedRef(parent, 'Parent');
    if (ref) related.push(ref);
  }
  for (const subtask of Array.isArray(fields.subtasks) ? fields.subtasks : []) {
    const ref = relatedRef(subtask, 'Subtask');
    if (ref) related.push(ref);
  }
  for (const link of Array.isArray(fields.issuelinks)
    ? fields.issuelinks
    : []) {
    if (!isObject(link)) continue;
    const type = isObject(link.type) ? link.type : {};
    const name = typeof type.name === 'string' ? type.name : 'Linked';
    const inward = !!link.inwardIssue;
    const ref = inward
      ? relatedRef(link.inwardIssue, relationWords(type.inward, name))
      : relatedRef(link.outwardIssue, relationWords(type.outward, name));
    if (!ref) continue;
    const id = typeof link.id === 'string' ? link.id : undefined;
    const blocks = isBlocksType({
      name,
      inward: typeof type.inward === 'string' ? type.inward : undefined,
      outward: typeof type.outward === 'string' ? type.outward : undefined,
    });
    related.push({
      ...ref,
      ...(id ? { linkId: id, ...markers.get(id) } : {}),
      ...(blocks
        ? { blocking: inward ? ('by' as const) : ('blocks' as const) }
        : {}),
    });
  }
  // As the app holds them now.
  return related.map((item) => {
    const row = stored(item.key);
    if (!row) return item;
    return {
      ...item,
      summary: row.summary || item.summary,
      type: row.issue_type || item.type,
      status: {
        id: row.status_id || item.status.id,
        name: row.status_name || item.status.name,
        category: CATEGORIES[row.status_category] ?? item.status.category,
      },
    };
  });
}

/** The open sprint's name (active, else future); none: the backlog. */
export function sprintOf(
  fields: Fields,
  field: string | null,
): string | undefined {
  return (field && openSprintOf(fields[field])?.name) || undefined;
}

/** Runs a query by name with its params. */
