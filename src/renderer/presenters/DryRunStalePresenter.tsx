import { Button, Notice } from '../primitives';

/** `⚠ Couldn’t run again: … Showing the last results. [Run again]`. */
export function DryRunStalePresenter({
  error,
  onRerun,
}: {
  error: string;
  onRerun: () => void;
}) {
  return (
    <Notice
      icon="warning"
      tone="warning"
      actions={
        <Button variant="flat" onClick={onRerun}>
          Run again
        </Button>
      }
    >
      Couldn’t run again: {error} Showing the last results; apply is off until a
      run succeeds.
    </Notice>
  );
}
