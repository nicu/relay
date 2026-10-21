// A Jira issue key (`PAY-12`): the project's key (a capital letter, then at
// least one more capital, digit or `_`, as Jira Cloud allows), a dash and
// the issue's number. The one pattern for every place that finds, checks or
// links keys, in main and in the renderer.

/** The key's pattern, to build a larger expression from (no groups). */
export const ISSUE_KEY_SOURCE = String.raw`[A-Z][A-Z0-9_]+-\d+`;

const WHOLE = new RegExp(`^${ISSUE_KEY_SOURCE}$`);
const IN_TEXT = new RegExp(String.raw`\b${ISSUE_KEY_SOURCE}\b`, 'g');

/** Whether text is a Jira key, as written (upper case); not `Worklog`. */
export function isIssueKey(text: string): boolean {
  return WHOLE.test(text);
}

/** The Jira keys in text, in order, once each. */
export function issueKeysIn(text: string): string[] {
  return [...new Set(text.match(IN_TEXT) ?? [])];
}
