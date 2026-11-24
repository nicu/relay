import { useEffect, useEffectEvent, useRef } from 'react';
import type { InboxItem, SnoozeCondition } from '../../shared/data/inbox';
import { snoozesOthers, snoozeTitle } from '../../shared/inbox-selection';
import { snoozeConditionOptions } from '../view-models/inboxDetail';
import { snoozeMenu, snoozeTimes } from '../view-models/snoozeMenu';
import { runCommand } from './useCommands';
import { menuAnchor, useContextMenu } from './useContextMenu';
import { useInboxCursor } from './useInboxCursor';
import { useStore } from './useStore';

const pick = (until?: number, condition?: SnoozeCondition) =>
  void runCommand('inbox.snoozeSelectedUntil', { until, condition });

/**
 * H or the Snooze button: the snooze menu, under the button the returned ref
 * wraps. Ticked rows are what H snoozes; conditions only when that is this
 * one item.
 */
export function useInboxSnoozeMenu(item: InboxItem | undefined) {
  const [cursor, setCursor] = useInboxCursor();
  const prefs = useStore('app.preferences');
  const openMenu = useContextMenu();
  const anchorRef = useRef<HTMLSpanElement>(null);
  const shown = useRef(false);

  const showMenu = useEffectEvent(() => {
    if (!cursor.snoozeMenu || shown.current) return;
    if (!item) {
      setCursor({ snoozeMenu: false });
      return;
    }
    const many = snoozesOthers(cursor.picked, item.id);
    const anchor = anchorRef.current;
    shown.current = true;
    void openMenu(
      snoozeMenu(
        many
          ? snoozeTitle(cursor.picked.size)
          : snoozeTitle(1, item.issue?.key ?? 'Worklog'),
        snoozeTimes(Date.now(), (until) => pick(until), prefs),
        snoozeConditionOptions(many ? undefined : item, (condition) =>
          pick(undefined, condition),
        ),
      ),
      anchor ? menuAnchor(anchor) : undefined,
    ).finally(() => {
      shown.current = false;
      setCursor({ snoozeMenu: false });
    });
  });
  // As H asks for it, not as the picked rows or preferences change.
  const wanted = cursor.snoozeMenu;
  useEffect(() => showMenu(), [wanted]);

  return anchorRef;
}
