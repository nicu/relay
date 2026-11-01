// An issue's rail: what a Details row's text becomes, and what it says about
// Links and Development.

/** The Details rows edited in place. */
export type RailField = 'labels' | 'duedate' | 'startDate' | 'points';

/** What's typed in a row as the field takes it: empty clears (but labels). */
export function railFieldValue(field: RailField, typed: string) {
  const value = typed.trim();
  if (field === 'labels') return value;
  if (value === '') return null;
  return field === 'points' ? Number(value) : value;
}

/** A pasted link as a URL: `https://` unless it says how. */
export function linkUrl(typed: string) {
  return /^https?:\/\//i.test(typed) ? typed : `https://${typed}`;
}

/** Where Development's rows come from, or why there are none. */
export function developmentHint(
  issueKey: string,
  hasDevelopment: boolean,
  /** The browser sign-in can't read Jira's development info (main skips it). */
  browserSignIn: boolean,
) {
  if (hasDevelopment) {
    return `Found by the key ${issueKey} in branch names, PR titles and commit messages.`;
  }
  return browserSignIn
    ? 'Jira shares development info only when signed in with an API token.'
    : `Nothing from GitHub or Bitbucket yet. Jira links a branch, commit or PR when ${issueKey} is in its name.`;
}
