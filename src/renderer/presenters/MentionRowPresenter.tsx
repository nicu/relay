import { Icon, RailItem } from '../primitives';
import type { MentionPlaceView } from '../view-models/issueRail';

/** A place naming the issue: its kind's glyph, the words around the key, where. */
export function MentionRowPresenter({
  place,
  focused,
  nested,
}: {
  place: MentionPlaceView;
  focused?: boolean;
  /** Under its issue in a tree. */
  nested?: boolean;
}) {
  return (
    <RailItem
      testId={{ id: 'mention-row', 'data-place': place.id }}
      nested={nested}
      lead={<Icon name={place.icon} size="sm" />}
      label={place.text}
      runs={place.runs}
      meta={place.where}
      interactive
      focused={focused}
    />
  );
}
