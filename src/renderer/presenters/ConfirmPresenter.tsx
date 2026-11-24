import type { ReactNode } from 'react';
import { Button, Dialog, Text } from '../primitives';

/**
 * A yes/no question ("Delete rule?") with Cancel and a confirm button; with
 * no confirm, a note closed by its one button (`cancelLabel`: OK). An
 * `alternative` is a second way to go on, between them ("Wait Until Sent").
 * What it asks about goes under the detail (`children`: Clear data's list
 * of what is gone for good); `danger` when the confirm can't be undone.
 */
export function ConfirmPresenter({
  testId = 'confirm',
  title,
  detail,
  confirmLabel,
  cancelLabel = 'Cancel',
  danger = false,
  closable = false,
  onConfirm,
  onCancel,
  onDismiss = onCancel,
  alternative,
  children,
}: {
  /** Its own id where it isn't the app's one confirm (`clear-data-confirm`). */
  testId?: string;
  title: string;
  detail: string;
  confirmLabel?: string;
  cancelLabel?: string;
  /** The confirm button reads as destructive. */
  danger?: boolean;
  /** A × in its header. */
  closable?: boolean;
  onConfirm?: () => void;
  onCancel: () => void;
  /** Esc or the ×, when that isn't the cancel button's (Clear data's Back). */
  onDismiss?: () => void;
  alternative?: { label: string; onClick: () => void };
  children?: ReactNode;
}) {
  return (
    <Dialog
      testId={testId}
      title={title}
      closable={closable}
      onDismiss={onDismiss}
      footer={
        <>
          <Button
            testId={`${testId}-cancel`}
            variant={onConfirm ? 'flat' : 'primary'}
            onClick={onCancel}
          >
            {cancelLabel}
          </Button>
          {alternative && (
            <Button
              testId={`${testId}-alternative`}
              variant="flat"
              onClick={alternative.onClick}
            >
              {alternative.label}
            </Button>
          )}
          {onConfirm && (
            <Button
              testId={`${testId}-accept`}
              variant={danger ? 'danger' : 'primary'}
              onClick={onConfirm}
            >
              {confirmLabel}
            </Button>
          )}
        </>
      }
    >
      <Text testId={`${testId}-detail`} variant="detailMuted">
        {detail}
      </Text>
      {children}
    </Dialog>
  );
}
