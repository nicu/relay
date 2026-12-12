// A Jira issue key (`PAY-12`): the project's key (a capital letter, then at
// least one more capital, digit or `_`, as Jira Cloud allows), a dash and
// the issue's number (never with a leading 0). The one pattern for every
// place that finds, checks or links keys, in main and in the renderer.

import { escapeRegExp } from './text-match';

/** The key's pattern, to build a larger expression from (no groups). */
export const ISSUE_KEY_SOURCE = String.raw`[A-Z][A-Z0-9_]+-[1-9]\d*`;

/**
 * Where a key may start in text: not inside a longer word or identifier
 * (`TNL-RCIP-0072723`, a member's id, holds no `RCIP-…` key). It may end at
 * a dash (`feature/PAY-12-retry`).
 */
export const ISSUE_KEY_START = String.raw`(?<![\w-])`;

const WHOLE = new RegExp(`^${ISSUE_KEY_SOURCE}$`);
const IN_TEXT = new RegExp(
  String.raw`${ISSUE_KEY_START}${ISSUE_KEY_SOURCE}\b`,
  'g',
);

/** Whether text is a Jira key, as written (upper case); not `Worklog`. */
export function isIssueKey(text: string): boolean {
  return WHOLE.test(text);
}

/** A project's key as typed, any case, then a dash and digits so far. */
const TYPED = /^[A-Za-z][A-Za-z0-9_]*(-\d*)?$/;

/**
 * Whether typed text is the start of a key, any case (`cars-2`, `ONE-`);
 * with `projectAlone`, a project's key on its own too (`CARS`).
 */
export function isTypedKey(
  text: string,
  { projectAlone = false }: { projectAlone?: boolean } = {},
): boolean {
  const match = TYPED.exec(text);
  return !!match && (projectAlone || match[1] !== undefined);
}

/** The Jira keys in text, in order, once each. */
export function issueKeysIn(text: string): string[] {
  return [...new Set(text.match(IN_TEXT) ?? [])];
}

/** A key's project: `PAY` of `PAY-12`. */
export function issueKeyProject(key: string): string {
  return key.slice(0, key.lastIndexOf('-'));
}

/**
 * Whether a key's project is one the user can browse (`jira.projects`);
 * with none read yet, the pattern alone decides.
 */
export function inKnownProject(
  key: string,
  projects: readonly string[],
): boolean {
  return projects.length === 0 || projects.includes(issueKeyProject(key));
}

/**
 * A commit's subject without the issue key it opens with (`[PAY-995]: `,
 * `PAY-995 - `), where it shows under that issue already.
 */
export function withoutKey(label: string, issueKey: string): string {
  const key = escapeRegExp(issueKey);
  const stripped = label.replace(
    new RegExp(`^\\s*\\[?${key}\\]?\\s*[:\\-–]?\\s*`, 'i'),
    '',
  );
  return stripped || label;
}

/**
 * The key an issue has now, following the renames `issues.renamed` keeps
 * (a new issue's or a draft's local key, then its Jira key). A key renamed
 * to nothing (a draft discarded) stays as asked: there's nowhere to go.
 */
export function currentKey(
  key: string,
  renames: readonly { from: string; to: string | null }[],
): string {
  let now = key;
  for (const { from, to } of renames) if (from === now && to) now = to;
  return now;
}
