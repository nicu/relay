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
    if (where === 'app') void runCommand('issue.open', { key });
    else void runCommand('issue.openInBrowser', { key });
  }
}
