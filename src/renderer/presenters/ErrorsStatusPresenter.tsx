import { Icon, StatusButton } from '../primitives';

const LABELS = ['Errors'] as const;

/**
 * The title bar's errors, before the sync status and drawn as it is:
 * `⚠ Errors 3`, recorded since the Errors page last showed; opens it.
 */
export function ErrorsStatusPresenter({
  count,
  onOpen,
}: {
  count: number;
  onOpen: () => void;
}) {
  return (
    <StatusButton
      testId="errors-status"
      lead={<Icon name="warning" size="sm" />}
      label="Errors"
      labels={LABELS}
      count={count}
      tone="fail"
      title={`${count} ${count === 1 ? 'error' : 'errors'} · Open Errors`}
      onClick={onOpen}
    />
  );
}
