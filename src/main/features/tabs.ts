import type { AppContext } from '../core/context';
import type { RecordUndo } from '../data/mutations';
import { createTabs } from '../data/tabs';
import type { TabsGroupBy } from '../../shared/tabs';
import type { IssueData } from './issues';

/** What other main features may do to the tabs. */
export interface TabsFeature {
  /** Closes every tab, pinned too, with its groups and recent issues (Clear data). */
  clear(): void;
}

/**
 * The `tabs.*` main commands, on the verbs of data/tabs.ts. Without a key or
 * group id they act on the tab the window shows and its group.
 */
export function registerTabs(
  context: AppContext,
  data: IssueData,
  record: RecordUndo,
): TabsFeature {
  const { commands, stores, settings } = context;
  const tabs = createTabs({ data, settings, stores, record });

  commands.handle('tabs.open', ({ key, groupId, reveal }, origin) =>
    tabs.open(key, groupId, reveal ? { window: null } : origin),
  );
  commands.handle('tabs.visit', ({ key }) => tabs.visit(key));
  commands.handle('tabs.preview', ({ key }) => tabs.showPreview(key));
  commands.handle('tabs.renameIssue', ({ from, to }) =>
    tabs.renameIssue(from, to),
  );
  commands.handle('tabs.forget', ({ keys }) => tabs.forget(keys));
  commands.handle('tabs.close', (params, origin) =>
    tabs.close(params?.keys, origin),
  );
  commands.handle('tabs.closeOthers', (params, origin) =>
    tabs.closeOthers(params?.key, origin),
  );
  commands.handle('tabs.closeAll', (_params, origin) => tabs.closeAll(origin));
  commands.handle('tabs.setPinned', ({ key, pinned }, origin) =>
    tabs.setPinned(key, pinned, origin),
  );
  commands.handle('tabs.move', ({ key, ...drop }, origin) =>
    tabs.move(key, drop, origin),
  );

  commands.handle('tabs.group', (params, origin) => tabs.group(params, origin));
  commands.handle('tabs.ungroup', (params, origin) =>
    tabs.ungroup(params?.keys, origin),
  );
  commands.handle('tabs.moveGroup', ({ id, before }, origin) =>
    tabs.moveGroup(id, before, origin),
  );
  commands.handle('tabs.updateGroup', ({ id, ...change }, origin) =>
    tabs.updateGroup(id, change, origin),
  );
  commands.handle('tabs.toggleGroup', (params) => tabs.toggleGroup(params?.id));
  commands.handle('tabs.dissolveGroup', (params, origin) =>
    tabs.dissolveGroup(params?.id, origin),
  );
  commands.handle('tabs.closeGroup', (params, origin) =>
    tabs.closeGroup(params?.id, origin),
  );
  const groupBy = (value: TabsGroupBy) => () =>
    commands.run('settings.set', { key: 'tabsGroupBy', value }, null);
  commands.handle('tabs.groupByEpic', groupBy('epic'));
  commands.handle('tabs.groupByStatus', groupBy('status'));
  commands.handle('tabs.groupByNone', groupBy('none'));

  return { clear: tabs.clear };
}
