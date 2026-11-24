import { useEffect, useEffectEvent, useRef, useState } from 'react';
import type { InboxItem } from '../../shared/data/inbox';
import { issueKeysOf, snoozeTitle } from '../../shared/inbox-selection';
import { snoozeMenu, snoozeTimes } from '../view-models/snoozeMenu';
import { runCommand } from './useCommands';
import { menuAnchor, useContextMenu } from './useContextMenu';
import { useStore } from './useStore';

/** The bulk bar's snooze menu, with the items it will snooze. */
export function useBulkSnooze(all: readonly InboxItem[]) {
  const prefs = useStore('app.preferences');
  const openMenu = useContextMenu();
  const [ids, setIds] = useState<string[] | null>(null);
  const anchorRef = useRef<HTMLSpanElement>(null);
  const shown = useRef(false);
  const showMenu = useEffectEvent((ids: string[]) => {
    if (shown.current) return;
    const anchor = anchorRef.current;
    shown.current = true;
    void openMenu(
      snoozeMenu(
        snoozeTitle(ids.length, issueKeysOf(all, ids)[0]),
        snoozeTimes(
          Date.now(),
          (until) => void runCommand('inbox.snoozeSelectedUntil', { until }),
          prefs,
        ),
      ),
      anchor ? menuAnchor(anchor) : undefined,
    ).finally(() => {
      shown.current = false;
      setIds(null);
    });
  });
  useEffect(() => {
    if (ids) showMenu(ids);
  }, [ids]);
  return { ids, setIds, anchorRef };
}
