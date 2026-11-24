import type { InboxItem } from '../../shared/data/inbox';
import { plural } from '../../shared/format';
import { anyUnread } from '../../shared/inbox-items';
import { issueKeysOf, rowTargets } from '../../shared/inbox-selection';
import { runCommand } from './useCommands';
import { useContextMenu } from './useContextMenu';
import { useInboxCursor } from './useInboxCursor';
import type { InboxRowActions } from './useInboxRowActions';
import type { TargetCommand } from './useInboxTriage';
import { useIssueFieldMenus } from './useIssueFieldMenus';
import { issueMenu, useIssueEntries } from './useIssueLinks';
import { usePlatform } from './usePlatform';

/**
 * A row's menu. Right-click on a ticked row (several ticked) acts on all of
 * them; otherwise on just that row.
 */
export function useInboxRowMenu({
  all,
  picked,
  runOn,
  actions: { openInApp, copy },
}: {
  all: readonly InboxItem[];
  picked: string[];
  runOn: (ids: string[], id: TargetCommand) => void;
  actions: InboxRowActions;
}) {
  const [cursor] = useInboxCursor();
  const { acceleratorFor } = usePlatform();
  const openMenu = useContextMenu();
  const entriesFor = useIssueEntries();
  const { fieldEntries } = useIssueFieldMenus();

  return (item: InboxItem, at?: { x: number; y: number }) => {
    const { many, ids } = rowTargets(item.id, cursor.picked, picked);
    const key = item.issue?.key;
    const issue = entriesFor(key);
    const readEntry = {
      label: anyUnread(all, ids) ? 'Mark as read' : 'Mark as unread',
      accelerator: acceleratorFor('inbox.toggleRead'),
      run: () => runOn(ids, 'inbox.toggleRead'),
    };
    const triage = [
      {
        label: 'Snooze…',
        accelerator: acceleratorFor('inbox.snooze'),
        run: () => runOn(ids, 'inbox.snooze'),
      },
      {
        label: 'Done',
        accelerator: acceleratorFor('inbox.done'),
        run: () => runOn(ids, 'inbox.done'),
      },
      {
        label: 'Not mine',
        accelerator: acceleratorFor('inbox.dismiss'),
        run: () => runOn(ids, 'inbox.dismiss'),
      },
    ];
    if (many) {
      const keys = issueKeysOf(all, ids);
      void openMenu(
        [
          { header: `${ids.length} selected` },
          readEntry,
          ...triage,
          { separator: true },
          {
            label: `Copy ${plural(keys.length, 'key')}`,
            accelerator: acceleratorFor('issue.copyKey'),
            enabled: keys.length > 0,
            run: () => copy(ids, 'key'),
          },
        ],
        at,
      );
      return;
    }
    void openMenu(
      issueMenu(
        key ?? 'Worklog',
        // Peek opens the item here (Enter, Space); ⌘T its tab.
        {
          ...issue,
          openInTab: {
            ...issue.openInTab,
            accelerator: acceleratorFor('issue.openInTab'),
          },
          peek: {
            ...issue.peek,
            accelerator: 'Enter',
            run: () => openInApp(item.id),
          },
        },
        {
          fields: key ? fieldEntries(key) : [],
          actions: [
            readEntry,
            ...triage,
            {
              label: 'Hide changes like this…',
              enabled: item.events.length > 0,
              run: () =>
                void runCommand('rules.fromEvent', { itemId: item.id }),
            },
          ],
        },
      ),
      at,
    );
  };
}
