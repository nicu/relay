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
      shortcut={
        action && 'command' in action && !('params' in action)
          ? shortcutFor(action.command)
          : undefined
      }
      // Undo and Redo: the app's, even if a text field has focus.
      onAction={
        action &&
        (() => {
          // A sticky toast's action is its answer: it goes once acted on.
          if (toast.sticky) void runCommand('app.dismissToast', undefined);
          // A notice's button: any command, by id.
          if ('call' in action)
            void runCommand(action.call.id, action.call.params);
          else if (action.command === 'issues.changeStatus')
            void runCommand(action.command, action.params);
          else if (action.command === 'issues.moveWithFields')
            void runCommand(action.command, action.params);
          else if (action.command === 'updates.download')
            void runCommand(action.command, undefined);
          else if (action.command === 'playbooks.open')
            void runCommand(action.command, action.params);
          else if (action.command === 'timesheet.acceptDrafts')
            void runCommand(action.command, action.params);
          else if (action.command === 'browser.openCapture')
            void runCommand(action.command, action.params);
          else void runCommand(action.command, { app: true });
        })
      }
      onDismiss={
        toast.sticky
          ? () => void runCommand('app.dismissToast', undefined)
          : undefined
      }
    />
  );
}
