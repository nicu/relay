import { Button, Dialog, Text } from '../primitives';

/**
 * A yes/no question ("Delete rule?") with Cancel and a confirm button; with
 * no confirm, a note closed by its one button (`cancelLabel`: OK).
 */
export function ConfirmPresenter({
  title,
  detail,
  confirmLabel,
  cancelLabel = 'Cancel',
  onConfirm,
  onCancel,
}: {
  title: string;
  detail: string;
  confirmLabel?: string;
  cancelLabel?: string;
  onConfirm?: () => void;
  onCancel: () => void;
}) {
  return (
    <Dialog
      title={title}
      onDismiss={onCancel}
      footer={
        <>
          <Button variant={onConfirm ? 'flat' : 'primary'} onClick={onCancel}>
            {cancelLabel}
          </Button>
          {onConfirm && (
            <Button variant="primary" onClick={onConfirm}>
              {confirmLabel}
            </Button>
          )}
        </>
      }
    >
      <Text variant="detailMuted">{detail}</Text>
    </Dialog>
  );
}
