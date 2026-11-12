import { Icon, StatusButton, type StatusShape } from '../primitives';

const LABELS = ['Errors'] as const;

/**
 * The errors recorded since the Errors page last showed, beside the sync
 * status: `⚠ Errors 3` (the sidebar's footer: a `⚠ 3` badge); opens it.
 */
export function ErrorsStatusPresenter({
  count,
  shape,
  onOpen,
}: {
  count: number;
  shape?: StatusShape;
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
      shape={shape}
      title={`${count} ${count === 1 ? 'error' : 'errors'} · Open Errors`}
      onClick={onOpen}
    />
  );
}
