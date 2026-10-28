import { Toast } from '../primitives';

/** The confirmation after an action: what happened, and how to take it back. */
export function ToastPresenter({
  message,
  actionLabel,
  shortcut,
  onAction,
  onDismiss,
}: {
  message: string;
  actionLabel?: string;
  shortcut?: string;
  onAction?: () => void;
  /** A toast that stays: closes it. */
  onDismiss?: () => void;
}) {
  return (
    <Toast
      message={message}
      actionLabel={actionLabel}
      shortcut={shortcut}
      onAction={onAction}
      onDismiss={onDismiss}
    />
  );
}
