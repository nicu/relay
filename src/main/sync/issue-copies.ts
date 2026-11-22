// An issue carries copies of others: its parent's summary, its links' and
// subtasks' statuses. One of those changing doesn't touch it in Jira, so a
// sync that reads only what changed writes the copies itself.

import { isEqual } from '../../shared/equal';
import type { IssueRow } from '../db/issues';

/** An issue as a copy of it is rewritten from. */
export interface CopySource {
  id?: string;
  key: string;
  fields: Record<string, unknown>;
}

interface Copy {
  id?: string;
  key?: string;
  fields?: Record<string, unknown>;
}

/** What a copy has of the issue it's of. */
const COPIED = ['summary', 'status', 'issuetype', 'priority'] as const;

/** `sources` to look copies up in, by id and by key. */
export function copySources(issues: readonly CopySource[]) {
  const found = new Map<string, CopySource>();
  for (const issue of issues) {
    found.set(`key:${issue.key}`, issue);
    if (issue.id) found.set(`id:${issue.id}`, issue);
  }
  return found;
}

/**
 * The row with its copies of `sources` as they are now, or null with none
 * out of date. `raw` is the row's payload parsed.
 */
export function withCurrentCopies(
  row: () => IssueRow | null,
  raw: unknown,
  sources: ReadonlyMap<string, CopySource>,
): IssueRow | null {
  const payload = structuredClone(raw) as {
    fields?: {
      parent?: Copy;
      subtasks?: Copy[];
      issuelinks?: { inwardIssue?: Copy; outwardIssue?: Copy }[];
    };
  } | null;
  const fields = payload?.fields;
  if (!fields) return null;
  const { parent, subtasks, issuelinks } = fields;
  const copies = [
    parent,
    ...(Array.isArray(subtasks) ? subtasks : []),
    ...(Array.isArray(issuelinks)
      ? issuelinks.flatMap((link) => [link?.inwardIssue, link?.outwardIssue])
      : []),
  ];
  const oldParent = parent?.key;
  let changed = false;
  for (const copy of copies) {
    if (!copy) continue;
    const source =
      (copy.id ? sources.get(`id:${copy.id}`) : undefined) ??
      (copy.key ? sources.get(`key:${copy.key}`) : undefined);
    if (!source) continue;
    if (copy.key && copy.key !== source.key) {
      copy.key = source.key;
      changed = true;
    }
    if (!copy.fields) continue;
    for (const name of COPIED) {
      const now = source.fields[name];
      if (now === undefined || !(name in copy.fields)) continue;
      if (isEqual(copy.fields[name], now)) continue;
      copy.fields[name] = now;
      changed = true;
    }
  }
  if (!changed) return null;
  const stored = row();
  if (!stored) return null;
  const next = { ...stored, raw: JSON.stringify(payload) };
  // The columns of it, unless they name another parent (set here since).
  if (parent?.key && oldParent) {
    const summary = parent.fields?.summary;
    const named = typeof summary === 'string' ? summary : undefined;
    if (stored.epic_key === oldParent) {
      next.epic_key = parent.key;
      next.epic_summary = named ?? stored.epic_summary;
    } else if (stored.parent_key === oldParent) {
      next.parent_key = parent.key;
      next.parent_summary = named ?? stored.parent_summary;
    }
  }
  return next;
}
