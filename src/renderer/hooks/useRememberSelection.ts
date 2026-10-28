import { useEffect, useRef } from 'react';
import { runCommand } from './useCommands';
import { setInboxCursor, useInboxCursor } from './useInboxCursor';
import { setIssueCursor, useIssueCursor } from './useIssueCursor';
import { setMailCursor, useMailCursor } from './useMailCursor';
import { readStore } from './useStore';

/** Cursor moves settle this long before they're written down. */
const SETTLE = 400;

/**
 * Keeps what is open (the Inbox item, a list's issue, the Mail page's
 * thread) for the next launch, and with `restore` puts back what was open
 * last time, once per window.
 * Mount once, in the main window.
 */
export function useRememberSelection(restore: boolean) {
  const restored = useRef(false);
  if (!restored.current) {
    restored.current = true;
    const place = restore ? readStore('app.place') : null;
    if (place?.inboxItem) setInboxCursor({ current: place.inboxItem });
    if (place?.issue?.key) setIssueCursor(place.issue);
    if (place?.mailThread) setMailCursor({ current: place.mailThread });
  }

  const [inbox] = useInboxCursor();
  const [issue] = useIssueCursor();
  const [mail] = useMailCursor();
  const inboxItem = inbox.current;
  const mailThread = mail.current;
  const { view, key } = issue;
  useEffect(() => {
    const timer = setTimeout(() => {
      void runCommand('nav.rememberSelection', {
        inboxItem,
        issue: { view, key },
        mailThread,
      });
    }, SETTLE);
    return () => clearTimeout(timer);
  }, [inboxItem, view, key, mailThread]);
}
