import type { InboxItem } from '../../shared/data/inbox';
import { anyUnread } from '../../shared/inbox-items';
import { issueKeysOf, rowTargets } from '../../shared/inbox-selection';
import type { CaptureActions } from './useCaptureCommands';
import { runCommand } from './useCommands';
import type { MenuEntry } from './useContextMenu';
import { useContextMenu } from './useContextMenu';
import { useInboxCursor } from './useInboxCursor';
import type { InboxRowActions } from './useInboxRowActions';
import type { TargetCommand } from './useInboxTriage';
import { useIssueFieldMenus } from './useIssueFieldMenus';
import { issueMenu, useIssueEntries } from './useIssueLinks';
import { usePlatform } from './usePlatform';

/** A capture row's own entries, over Inbox's. */
function captureEntries(
  item: InboxItem,
  actions: CaptureActions | undefined,
): MenuEntry[] {
  const capture = item.capture;
  if (!capture || !actions) return [];
  return [
    { label: 'Extract…', run: () => actions.extract(capture) },
    { label: 'Comment on issue…', run: () => actions.comment(capture) },
    { label: 'New issue draft', run: () => actions.draft(capture) },
    {
      label: capture.issueKey ? 'Link to another issue…' : 'Link to issue…',
      run: () => actions.link(capture),
    },
    {
      label: 'Save to knowledge',
      enabled: !capture.saved,
      run: () => actions.save(capture),
    },
    { label: 'Delete capture', run: () => actions.remove(capture) },
    { separator: true },
  ];
}

/**
 * A row's menu. Right-click on a ticked row (several ticked) acts on all of
 * them; otherwise on just that row.
 */
export function useInboxRowMenu({
  all,
  picked,
  runOn,
  actions: { openInApp, copy },
  captureActions,
}: {
  all: readonly InboxItem[];
  picked: string[];
  runOn: (ids: string[], id: TargetCommand) => void;
  actions: InboxRowActions;
  /** A capture row's own (docs/plans/capture.md). */
  captureActions?: CaptureActions;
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
            label: `Copy ${keys.length} keys`,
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
        key ?? (item.capture ? 'Capture' : 'Worklog'),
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
            ...captureEntries(item, captureActions),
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
