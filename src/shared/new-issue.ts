// An issue created in the app that Jira hasn't taken yet: a temporary key
// (`NEW-` and upper-case hex, like any key once upper-cased, never a Jira key, so no sync asks Jira for it), shown as
// "New" until Jira gives the real one (docs/data-layer.md › Outbox).
//
// A draft is one held back until it's published: `D-` and a number (D-1,
// D-2), never reused, so drafts can name each other ("blocked by D-2") and
// agents can tell them apart; never a Jira key either (a project's key has
// two letters at least). Nothing of it goes to Jira; publishing renames it
// to a `NEW-` key, and it goes as a new issue does. (`DRAFT-` and hex: the
// first drafts' keys, still read.)

const NEW_KEY = /^NEW-[0-9A-F]{8}$/;
const DRAFT_KEY = /^(?:D-[1-9]\d*|DRAFT-[0-9A-F]{8})$/;

import { issueTypeKind, type IssueTypeKind } from './workflow';

export const isNewIssueKey = (key: string) => NEW_KEY.test(key);

export const isDraftIssueKey = (key: string) => DRAFT_KEY.test(key);

/** Made in the app and not in Jira yet: new or a draft. */
export const isLocalIssueKey = (key: string) =>
  isNewIssueKey(key) || isDraftIssueKey(key);

/** A fresh temporary key, made by whoever creates the issue. */
export function newIssueKey() {
  return `NEW-${crypto.randomUUID().replace(/-/g, '').slice(0, 8).toUpperCase()}`;
}

/** The draft with this number's key (main hands numbers out: `issues.newDraftKey`). */
export const draftKey = (n: number) => `D-${n}`;

/** A draft key's number; 0 for the old hex ones. */
export const draftNumber = (key: string) =>
  /^D-(\d+)$/.exec(key) ? Number(key.slice(2)) : 0;

/** The issue named in a sentence: `PAY-12`, `D-2`, "this new issue". */
export const keyInText = (key: string) =>
  isNewIssueKey(key) ? 'this new issue' : key;

/** The key as shown: "New" for one Jira hasn't given yet; a draft's own. */
export const shownKey = (key: string) => (isNewIssueKey(key) ? 'New' : key);

/** The type picked when a project's types load: a Task if it has one. */
export const defaultIssueType = <T extends { name: string }>(
  types: readonly T[],
  /** The kind asked for (New epic): its type when the project has one. */
  kind?: IssueTypeKind,
) =>
  (kind && types.find((type) => issueTypeKind(type.name) === kind)) ||
  (types.find((type) => type.name === 'Task') ?? types[0] ?? null);

/**
 * What the window does once a draft's publish comes back: from the draft's
 * own page, it opens what the publish came to (the issue in Jira, the new
 * issue waiting for Jira, or the draft again when refused); from anywhere
 * else it stays where it is. A refusal says why.
 */
export function afterPublish(
  draft: string,
  outcome:
    | { state: 'published' | 'queued'; key: string }
    | { state: 'failed'; key: string; error: string },
  { onDraftPage }: { onDraftPage: boolean },
): { open?: string; toast?: string } {
  return {
    ...(onDraftPage ? { open: outcome.key } : {}),
    ...(outcome.state === 'failed'
      ? { toast: `Couldn’t publish ${draft}: ${outcome.error}` }
      : {}),
  };
}
