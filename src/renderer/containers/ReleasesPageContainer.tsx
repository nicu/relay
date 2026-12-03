import { RELEASES_LIST } from '../../shared/data/queries';
import { RELEASES_EMPTY } from '../../shared/pages';
import { useReleaseLanes } from '../data/useReleaseLanes';
import { IssuesPageContainer } from './IssuesPageContainer';
import { ReleasesTimelineContainer } from './ReleasesTimelineContainer';

/**
 * The Releases page (docs/plans/releases-page.md): each project's last
 * shipped, current and next release with their issues, whoever has them
 * (My work's page on the `releases` list), grouped by release in date
 * order: a group per release in the list, a column per release on the
 * board, each header with its day, how soon and `done/total`, and ↗ to its
 * page; the groups start folded. Also a Timeline (a Gantt) and a Calendar
 * (Week, Month, by release day). Beside it its rail, the releases by role
 * (`ReleasesRailContainer`, ⌘I hides it); Space peeks at a row over it.
 */
export function ReleasesPageContainer() {
  const lanes = useReleaseLanes().data;
  return (
    <IssuesPageContainer
      viewId="releases"
      title="Releases"
      list={RELEASES_LIST}
      withPeople
      storageKey="relay.releases"
      loading="Loading the releases’ issues…"
      empty={RELEASES_EMPTY}
      defaultGrouping="release"
      lanes={lanes}
      foldedByDefault
      // To try against each other: a Gantt of the releases and their
      // issues, and a calendar placing each issue on its release's day.
      timeline={(list, _shown, rows) => (
        <ReleasesTimelineContainer
          list={list}
          rows={rows}
          lanes={lanes ?? []}
        />
      )}
      calendarLayout
    />
  );
}
