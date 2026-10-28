import { runCommand, useCommandHandler } from './useCommands';
import { useMailCursor } from './useMailCursor';
import { usePlatform } from './usePlatform';

/**
 * Open in Gmail and, on macOS, Open in Mail, window-wide: on the thread
 * named (a row's menu, an Inbox item), else the Mail page's open one. Main
 * finds where it is (`mail.openElsewhere`).
 */
export function useMailOpenCommands() {
  const [cursor] = useMailCursor();
  const { platform } = usePlatform();
  const threadOf = (params: { id: string } | undefined) =>
    params?.id ?? cursor.current;
  useCommandHandler('mail.openInGmail', (params) => {
    const threadId = threadOf(params);
    if (threadId) {
      void runCommand('mail.openElsewhere', { threadId, app: 'gmail' });
    }
  });
  useCommandHandler(
    'mail.openInMail',
    (params) => {
      const threadId = threadOf(params);
      if (threadId) {
        void runCommand('mail.openElsewhere', { threadId, app: 'mail' });
      }
    },
    platform === 'macos',
  );
}
