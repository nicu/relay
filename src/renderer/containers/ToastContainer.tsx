import { runCommand } from '../hooks/useCommands';
import { usePlatform } from '../hooks/usePlatform';
import { useStore } from '../hooks/useStore';
import { ToastPresenter } from '../presenters/ToastPresenter';

/** Shows main's current toast (`app.toast`), in whichever window is open. */
export function ToastContainer() {
  const toast = useStore('app.toast');
  const { shortcutFor } = usePlatform();
  if (!toast) return null;
  const action = toast.action;
  return (
    <ToastPresenter
      // A new toast replays its entrance even when the text repeats.
      key={toast.id}
      message={toast.message}
      actionLabel={action?.label}
      shortcut={action && shortcutFor(action.command)}
      // The app action even if a text field has focus.
      onAction={
        action && (() => void runCommand(action.command, { app: true }))
      }
    />
  );
}
