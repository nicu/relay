// An issue's rail: what a Details row's text becomes, and what it says about
// Links and Development.

import type { FieldEdit } from './data/mutations';

/** The Details rows edited in place. */
export type RailField = 'labels' | 'duedate' | 'startDate' | 'points';

/** A row's field edit. */
export type RailFieldEdit = Extract<FieldEdit, { field: RailField }>;

/** What's typed in a row as the field takes it: empty clears (but labels). */
export function railFieldEdit(field: RailField, typed: string): RailFieldEdit {
  const value = typed.trim();
  switch (field) {
    case 'labels':
      return { field, value };
    case 'points':
      return { field, value: value === '' ? null : Number(value) };
    default:
      return { field, value: value === '' ? null : value };
  }
}

/** A pasted link as a URL: `https://` unless it says how. */
export function linkUrl(typed: string) {
  return /^https?:\/\//i.test(typed) ? typed : `https://${typed}`;
}

/**
 * Where Development's rows come from. With none the section isn't drawn,
 * whatever the reason (nothing linked yet, or a browser sign-in, which
 * Jira's dev-status API doesn't answer).
 */
export function developmentHint(issueKey: string) {
  return `Found by the key ${issueKey} in branch names, PR titles and commit messages.`;
}
