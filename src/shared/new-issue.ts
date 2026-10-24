// An issue created in the app that Jira hasn't taken yet: a temporary key
// (`NEW-` and upper-case hex, like any key once upper-cased, never a Jira key, so no sync asks Jira for it), shown as
// "New" until Jira gives the real one (docs/data-layer.md › Outbox).
//
// A draft is one held back until it's published: `DRAFT-` and hex, shown
// as "Draft". Nothing of it goes to Jira; publishing renames it to `NEW-`
// with the same hex, and it goes as a new issue does.

const NEW_KEY = /^NEW-[0-9A-F]{8}$/;
const DRAFT_KEY = /^DRAFT-[0-9A-F]{8}$/;

export const isNewIssueKey = (key: string) => NEW_KEY.test(key);

export const isDraftIssueKey = (key: string) => DRAFT_KEY.test(key);

/** Made in the app and not in Jira yet: new or a draft. */
export const isLocalIssueKey = (key: string) =>
  isNewIssueKey(key) || isDraftIssueKey(key);

const hex = () =>
  crypto.randomUUID().replace(/-/g, '').slice(0, 8).toUpperCase();

/** A fresh temporary key, made by whoever creates the issue. */
export function newIssueKey() {
  return `NEW-${hex()}`;
}

/** A fresh draft's key. */
export function draftIssueKey() {
  return `DRAFT-${hex()}`;
}

/** The key a draft takes when it's published. */
export const publishedKey = (draft: string) => draft.replace(/^DRAFT-/, 'NEW-');

/** The issue named in a sentence: `PAY-12`, "this draft", "this new issue". */
export const keyInText = (key: string) =>
  isNewIssueKey(key)
    ? 'this new issue'
    : isDraftIssueKey(key)
      ? 'this draft'
      : key;

/** The key as shown: "New" or "Draft" for one Jira hasn't given yet. */
export const shownKey = (key: string) =>
  isNewIssueKey(key) ? 'New' : isDraftIssueKey(key) ? 'Draft' : key;
