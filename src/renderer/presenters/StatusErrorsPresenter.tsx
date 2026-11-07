import { GhostButton } from '../primitives';

/**
 * The status bar's errors: `⚠ 3 errors`, recorded since the Errors page
 * last showed; opens it.
 */
export function StatusErrorsPresenter({
  count,
  onOpen,
}: {
  count: number;
  onOpen: () => void;
}) {
  return (
    <GhostButton
      testId="status-bar-errors"
      icon="warning"
      tone="bad"
      label={`${count} ${count === 1 ? 'error' : 'errors'}`}
      title="Open Errors"
      onClick={onOpen}
    />
  );
}
