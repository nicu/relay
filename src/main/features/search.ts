import type { AppContext } from '../core/context';
import { ready } from './spotlight';

/**
 * The Search page from anywhere (docs/plans/shell-redesign.md › 5): ⌘K,
 * the sidebar's Search, MCP and plugins run `search.open`, which shows it
 * in the main window (opened if needed) on the query given. Search Jira
 * (`search.jira`) is the issues feature's, beside Jira's other searches.
 */
export function registerSearch({ commands, windows }: AppContext) {
  commands.handle('search.open', async (params) => {
    const existed = !!windows.get('main');
    const main = windows.open('main');
    if (!existed) await ready(main);
    await commands.run('search.show', params, main);
  });
}
