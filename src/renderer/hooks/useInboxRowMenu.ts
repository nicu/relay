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
import { commandEntry } from '../view-models/commandEntry';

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
    const readEntry = commandEntry(
      'inbox.toggleReadSelected',
      () => runOn(ids, 'inbox.toggleReadSelected'),
      {
        label: anyUnread(all, ids) ? 'Mark as read' : 'Mark as unread',
        accelerator: acceleratorFor('inbox.toggleReadSelected'),
      },
    );
    const triage = (
      [
        'inbox.snoozeSelected',
        'inbox.doneSelected',
        'inbox.dismissSelected',
      ] as const
    ).map((id) =>
      commandEntry(id, () => runOn(ids, id), {
        accelerator: acceleratorFor(id),
      }),
    );
    if (many) {
      const keys = issueKeysOf(all, ids);
      void openMenu(
        [
          { header: `${ids.length} selected` },
          readEntry,
          ...triage,
          { separator: true },
          commandEntry('issues.copyKey', () => copy(ids, 'key'), {
            label: `Copy ${plural(keys.length, 'key')}`,
            accelerator: acceleratorFor('issues.copyKey'),
            enabled: keys.length > 0,
          }),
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
            accelerator: acceleratorFor('issues.openInTab'),
          },
          peek: {
            ...issue.peek,
            accelerator: 'Enter',
            run: () => openInApp(item.id),
          },
        },
        {
          fields: key ? fieldEntries(key) : [],
          // Read, Snooze | Done, Not mine | a rule: as Inbox's header.
          actions: [
            readEntry,
            triage[0],
            { separator: true },
            triage[1],
            triage[2],
            { separator: true },
            commandEntry(
              'rules.fromEvent',
              () => void runCommand('rules.fromEvent', { itemId: item.id }),
              { enabled: item.events.length > 0 },
            ),
          ],
        },
      ),
      at,
    );
  };
}
