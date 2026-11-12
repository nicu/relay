import { Icon, StatusButton, type StatusShape } from '../primitives';

/**
 * The count of what waits for review (change sets, MCP requests), beside
 * the errors and drawn as they are: `N to review` (the sidebar's footer: a
 * badge in the accent with the count); opens the review on the oldest
 * (docs/plans/change-sets.md).
 */
export function ReviewStatusPresenter({
  count,
  title,
  shape,
  onOpen,
}: {
  count: number;
  shape?: StatusShape;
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
      shape={shape}
      tone={shape === 'badge' ? 'accent' : undefined}
      count={shape === 'badge' ? count : undefined}
      onClick={onOpen}
    />
  );
}
