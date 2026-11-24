import type { ReactNode } from 'react';
import { Button, Dialog, type TestId } from '../primitives';

/**
 * A dialog over a few controls that save as they change (the quick
 * actions, the Testing instructions field): nothing to confirm, only Done.
 */
export function EditDialogPresenter({
  testId,
  title,
  onClose,
  children,
}: {
  testId: TestId;
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <Dialog
      testId={testId}
      title={title}
      closable
      onDismiss={onClose}
      footer={
        <Button testId="edit-dialog-done" variant="primary" onClick={onClose}>
          Done
        </Button>
      }
    >
      {children}
    </Dialog>
  );
}
