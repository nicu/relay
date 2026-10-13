import { Button, Dialog, Text } from '../primitives';

/** A yes/no question ("Delete rule?") with Cancel and a confirm button. */
export function ConfirmPresenter({
  title,
  detail,
  confirmLabel,
  onConfirm,
  onCancel,
}: {
  title: string;
  detail: string;
  confirmLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <Dialog
      title={title}
      onDismiss={onCancel}
      footer={
        <>
          <Button variant="flat" onClick={onCancel}>
            Cancel
          </Button>
          <Button variant="primary" onClick={onConfirm}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      <Text variant="detailMuted">{detail}</Text>
    </Dialog>
  );
}
