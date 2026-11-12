import { Icon, StatusButton } from '../primitives';

/**
 * The title bar's count of what waits for review (change sets, MCP
 * requests), before the errors and drawn as they are, in the neutral tone:
 * `N to review`; opens the review on the oldest (docs/plans/change-sets.md).
 */
export function ReviewStatusPresenter({
  count,
  title,
  onOpen,
}: {
  count: number;
  /** What waits, by kind: "2 proposed change sets, 1 MCP request · Review". */
  title: string;
  onOpen: () => void;
}) {
  const label = `${count} to review`;
  return (
    <StatusButton
      testId="review-status"
      lead={<Icon name="check-circle" size="sm" />}
      label={label}
      labels={[label]}
      title={title}
      onClick={onOpen}
    />
  );
}
