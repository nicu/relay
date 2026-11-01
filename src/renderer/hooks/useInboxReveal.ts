import { useEffect, useRef } from 'react';
import type { InboxItem } from '../../shared/data/inbox';
import { useCommandHandler } from './useCommands';
import { useInboxCursor } from './useInboxCursor';

/**
 * An undo brought items back: open the first of them again, once it's here
 * (the command comes before the change reaches this window's read).
 */
export function useInboxReveal(all: readonly InboxItem[]) {
  const [, setCursor] = useInboxCursor();
  const revealing = useRef<string | null>(null);
  const reveal = (id: string) => {
    revealing.current = null;
    setCursor({ current: id, snoozeMenu: false });
  };
  useCommandHandler('inbox.reveal', ({ ids }) => {
    if (!ids[0]) return;
    if (all.some((item) => item.id === ids[0])) reveal(ids[0]);
    else revealing.current = ids[0];
  });
  useEffect(() => {
    const id = revealing.current;
    if (id && all.some((item) => item.id === id)) reveal(id);
  });
}
