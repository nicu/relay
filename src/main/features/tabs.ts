import type { AppContext } from '../core/context';
import type { RecordUndo } from '../data/mutations';
import { createTabs } from '../data/tabs';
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
  const tabs = createTabs({ data, settings, stores, record });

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

  return { clear: tabs.clear };
}
