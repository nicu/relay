// An issue created in the app that Jira hasn't taken yet: a temporary key
// (`NEW-` and upper-case hex, like any key once upper-cased, never a Jira key, so no sync asks Jira for it), shown as
// "New" until Jira gives the real one (docs/data-layer.md › Outbox).

const NEW_KEY = /^NEW-[0-9A-F]{8}$/;

export const isNewIssueKey = (key: string) => NEW_KEY.test(key);

/** A fresh temporary key, made by whoever creates the issue. */
export function newIssueKey() {
  return `NEW-${crypto.randomUUID().replace(/-/g, '').slice(0, 8).toUpperCase()}`;
}

/** The key as shown: "New" for one Jira hasn't given yet. */
export const shownKey = (key: string) => (isNewIssueKey(key) ? 'New' : key);
