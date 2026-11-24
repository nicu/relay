import { LinkTile, RailItem } from '../primitives';
import type { LinkView } from '../view-models/issueRail';

/** One link: its brand's tile, title and host; the URL as its tooltip. */
export function LinkRowPresenter({
  link,
  focused,
  nested,
}: {
  link: LinkView;
  focused?: boolean;
  /** In a tree beside rows that fold: the chevron's slot, so it lines up. */
  nested?: boolean;
}) {
  return (
    <RailItem
      testId={{ id: 'link-row', 'data-link-id': link.id }}
      nested={nested}
      lead={<LinkTile brand={link.brand} letter={link.letter} />}
      label={link.title}
      meta={link.meta ?? link.host}
      action={link.action}
      title={link.url}
      interactive
      focused={focused}
    />
  );
}
