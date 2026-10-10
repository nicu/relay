import { Toast } from '../primitives';

/** The confirmation after an action: what happened, and how to take it back. */
export function ToastPresenter({
  message,
  actionLabel,
  shortcut,
  onAction,
}: {
  message: string;
  actionLabel?: string;
  shortcut?: string;
  onAction?: () => void;
}) {
  return (
    <Toast
      message={message}
      actionLabel={actionLabel}
      shortcut={shortcut}
      onAction={onAction}
    />
  );
}
