// What several kinds of op share: an issue's stored raw fields, and how a
// change is quoted in the list of changes.

import type { IssueRepository, IssueRow } from '../../db/issues';

/** A comment found in Jira this long before its op was made can't be it. */
export const CLOCK_SKEW = 5 * 60_000;

/** One issue's raw payload's `fields`, as stored. */
export function rawFieldsOf(issues: IssueRepository, key: string) {
  try {
    const raw = JSON.parse(issues.row(key)?.raw ?? '{}') as {
      fields?: Record<string, unknown>;
    };
    return raw.fields ?? {};
  } catch {
    return {};
  }
}

/** Rewrites one issue's row and its raw payload's `fields`. */
export function patchRow(
  issues: IssueRepository,
  key: string,
  change: (row: IssueRow, fields: Record<string, unknown>) => void,
) {
  const row = issues.row(key);
  if (!row) return;
  let raw: { fields?: Record<string, unknown> } = {};
  try {
    raw = JSON.parse(row.raw) as typeof raw;
  } catch {
    // Unreadable: the columns still change.
  }
  const fields = { ...raw.fields };
  const next = { ...row };
  change(next, fields);
  issues.putRow({ ...next, raw: JSON.stringify({ ...raw, fields }) });
}

/** A comment's first words, on one line, for the list of changes. */
export const excerpt = (text: string, max = 48) => {
  const line = text.replace(/\s+/g, ' ').trim();
  return line.length > max ? `${line.slice(0, max - 1)}…` : line;
};
