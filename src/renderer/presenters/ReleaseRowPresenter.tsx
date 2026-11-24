import { RailItem, type TestId } from '../primitives';
import type { ReleaseRowView } from '../view-models/issueRail';
import { GroupMarkerPresenter } from './GroupMarkerPresenter';

/**
 * One release in a rail: its place's mark (shipped, current, next, late:
 * the Releases page's groups' mark), its name, and its day and `done/total`;
 * a click opens it (or, a release's projects, shows only theirs:
 * `selected` while its page does).
 */
export function ReleaseRowPresenter({
  testId,
  release,
  title,
  focused,
  selected,
}: {
  testId: TestId;
  release: ReleaseRowView;
  /** What hovering says (what a click does). */
  title?: string;
  focused?: boolean;
  selected?: boolean;
}) {
  return (
    <RailItem
      testId={testId}
      lead={
        <GroupMarkerPresenter marker={{ kind: 'release', ...release.place }} />
      }
      label={release.name}
      meta={release.meta}
      metaMono
      interactive
      focused={focused}
      selected={selected}
      title={title}
    />
  );
}
