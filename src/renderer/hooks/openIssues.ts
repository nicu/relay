import { runCommand } from './useCommands';

/** Opening many tabs at once is never what a stray Enter meant. */
const MAX_OPEN = 5;

/**
 * Opens the first few of these issues (each key once): their pages in the
 * app, each in a tab, or in Jira in the browser.
 */
export function openIssues(
  keys: readonly string[],
  where: 'app' | 'browser' = 'app',
) {
  for (const key of [...new Set(keys)].slice(0, MAX_OPEN)) {
    if (where === 'app') void runCommand('issues.open', { key });
    else void runCommand('issues.openInBrowser', { key });
  }
}

/**
 * Copies these issues' keys or links, one per line: one issue through its
 * own command (`issues.copyKey`, `issues.copyLink`), several as one text.
 */
export function copyIssues(
  keys: readonly string[],
  what: 'key' | 'link',
  hrefOf: (key: string) => string,
) {
  const unique = [...new Set(keys)];
  if (unique.length === 0) return;
  if (unique.length === 1) {
    const [key] = unique;
    void runCommand(what === 'key' ? 'issues.copyKey' : 'issues.copyLink', {
      key,
    });
    return;
  }
  const text = unique
    .map((key) => (what === 'key' ? key : hrefOf(key)))
    .join('\n');
  void runCommand('app.copyText', { text });
}
