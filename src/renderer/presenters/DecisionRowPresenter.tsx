import { Avatar, Icon, RailItem } from '../primitives';
import type { DecisionRowView } from '../view-models/decisions';

/** One decision: who decided, what, and `12 Nov · Ana Pop`. */
export function DecisionRowPresenter({
  decision,
  focused,
}: {
  decision: DecisionRowView;
  focused?: boolean;
}) {
  return (
    <RailItem
      testId={{ id: 'decision-row', 'data-decision-id': decision.id }}
      lead={
        decision.by ? (
          <Avatar
            testId="decision-row-avatar"
            name={decision.by.name}
            src={decision.by.avatarUrl}
            size="xs"
          />
        ) : (
          <Icon name="circle-check-big" size="sm" />
        )
      }
      label={decision.text}
      meta={decision.meta}
      title={decision.title}
      interactive={decision.opens}
      focused={focused}
    />
  );
}
