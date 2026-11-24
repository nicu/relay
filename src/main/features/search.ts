import type { AppContext } from '../core/context';
import { runInMainWindow } from '../windows/open-main';

/**
 * The Search page from anywhere (docs/plans/shell-redesign.md › 5): ⌘K,
 * the sidebar's Search, MCP and plugins run `search.open`, which shows it
 * in the main window (opened if needed) on the query given. Search Jira
 * (`search.jira`) is the issues feature's, beside Jira's other searches.
 */
export function registerSearch(context: AppContext) {
  context.commands.handle('search.open', async (params) => {
    await runInMainWindow(context, 'search.show', params);
  });
}
