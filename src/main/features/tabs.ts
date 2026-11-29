import type { AppContext } from '../core/context';
import type { RecordUndo } from '../data/mutations';
import { createTabs } from '../data/tabs';
import { isSearchedPage } from '../../shared/search-page';
import { issuePage } from '../../shared/tabs';
import type { IssueData } from './issues';

/** What other main features may do to the tabs. */
export interface TabsFeature {
  /** Closes every tab, pinned too, with the recent pages (Clear data). */
  clear(): void;
}

/**
 * The `tabs.*` main commands, on the verbs of data/tabs.ts. Without an id
 * they act on the tab the main window shows.
 */
export function registerTabs(
  context: AppContext,
  data: IssueData,
  record: RecordUndo,
): TabsFeature {
  const { commands, stores, settings } = context;
  const tabs = createTabs({ db: context.db, data, settings, stores, record });

  commands.handle('tabs.open', ({ page, key, ...rest }, origin) =>
    tabs.open({ ...rest, page: page ?? issuePage(key ?? '') }, origin),
  );
  commands.handle('tabs.navigate', ({ id, page }) => tabs.navigate(id, page));
  commands.handle('tabs.step', ({ id, by }) => tabs.step(id, by));
  commands.handle('tabs.visit', ({ key, page }) => {
    const shown = page ?? (key ? issuePage(key) : null);
    if (shown) tabs.visit(shown);
  });
  commands.handle('tabs.renameIssue', ({ from, to }) =>
    tabs.renameIssue(from, to),
  );
  commands.handle('tabs.forget', ({ keys }) => tabs.forget(keys));
  // The Search page's recent searches are Recently viewed's search pages.
  commands.handle('search.clearHistory', (_params, origin) =>
    tabs.forgetRecent(isSearchedPage, origin, {
      label: 'Clear search history',
      done: 'Cleared search history',
    }),
  );
  commands.handle('tabs.close', (params, origin) => tabs.close(params, origin));
  commands.handle('tabs.closeOthers', (params, origin) =>
    tabs.closeOthers(params?.id, origin),
  );
  commands.handle('tabs.closeAll', (_params, origin) => tabs.closeAll(origin));
  commands.handle('tabs.setPinned', ({ pinned, ...which }, origin) =>
    tabs.setPinned(which, pinned, origin),
  );
  commands.handle('tabs.move', ({ id, before }, origin) =>
    tabs.move(id, before, origin),
  );
  // ⇧⌘T: back where it was, and shown in the window that asked.
  commands.handle('tabs.reopen', (_params, origin) => {
    const id = tabs.reopenClosed(origin);
    if (id) void commands.run('tabs.show', { id }, origin.window);
    return id ? { id } : null;
  });

  return { clear: tabs.clear };
}
