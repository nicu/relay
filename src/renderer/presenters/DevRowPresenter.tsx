import { Icon, RailItem, StatePill, StatusIcon } from '../primitives';
import type { DevRowView } from '../view-models/issueRail';

/** A branch, PR, the commits, the checks or files read. */
export function DevRowPresenter({
  row,
  focused,
  nested,
}: {
  row: DevRowView;
  focused?: boolean;
  /** Under its issue in a tree. */
  nested?: boolean;
}) {
  return (
    <RailItem
      testId={{ id: 'dev-row', 'data-row-id': row.id, 'data-kind': row.kind }}
      lead={
        row.checks ? (
          <StatusIcon testId="dev-row-checks" kind={row.checks} />
        ) : (
          row.icon && <Icon name={row.icon} size="sm" />
        )
      }
      label={row.label}
      mono={row.mono}
      meta={row.meta}
      metaMono={row.kind === 'commits'}
      pill={
        row.pill && (
          <StatePill testId="dev-row-pill" tone={row.pill.tone}>
            {row.pill.label}
          </StatePill>
        )
      }
      interactive={!!row.onOpen}
      focused={focused}
      nested={nested}
    />
  );
}
