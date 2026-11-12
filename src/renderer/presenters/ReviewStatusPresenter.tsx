import { Icon, StatusButton } from '../primitives';

/**
 * The title bar's change sets waiting for review, before the errors and
 * drawn as they are, in the neutral tone: `N to review`; opens the review
 * on the oldest (docs/plans/change-sets.md).
 */
export function ReviewStatusPresenter({
  count,
  onOpen,
}: {
  count: number;
  onOpen: () => void;
}) {
  const label = `${count} to review`;
  return (
    <StatusButton
      testId="review-status"
      lead={<Icon name="check-circle" size="sm" />}
      label={label}
      labels={[label]}
      title={`${count} proposed ${count === 1 ? 'change set' : 'change sets'} · Review`}
      onClick={onOpen}
    />
  );
}
