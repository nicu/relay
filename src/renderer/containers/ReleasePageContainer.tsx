import { releaseList } from '../../shared/data/queries';
import { RELEASE_EMPTY } from '../../shared/pages';
import { useIssueLinks } from '../hooks/useIssueLinks';
import { useNow } from '../hooks/useNow';
import { moveSelectedToNext } from '../hooks/useReleaseCommands';
import { useReleaseAcross } from '../hooks/useReleaseAcross';
import { PageHeadPresenter } from '../presenters/PageHeadPresenter';
import { EpicProgressPresenter } from '../presenters/EpicProgressPresenter';
import { epicProgressView } from '../view-models/epicPage';
import type { IssueViewTool } from '../view-models/issuesView';
import { readinessSectionGroups } from '../view-models/releaseReadiness';
import { IssuesPageContainer } from './IssuesPageContainer';
import { ReleaseRoadmapContainer } from './ReleaseRoadmapContainer';

/**
 * Readiness (View › Grouping, never the default): Blocked, Not started, In
 * review or QA, In progress, Done, from statuses and links already stored.
 * Its groups say what Still open would, so nothing is pinned while shown.
 */
const READINESS_GROUPING = {
  value: 'readiness' as const,
  preferred: false,
  unpins: true,
  groups: readinessSectionGroups,
};

/** The release's moves beside View, on the page's selection (⌥⌘V). */
const RELEASE_TOOLS: readonly IssueViewTool[] = [
  {
    command: 'releases.moveToNextSelected',
    run: moveSelectedToNext,
    icon: 'release',
    label: 'Move to next release',
  },
];

/**
 * A release's page (`release:#4.2`, docs/plans/releases.md): every issue in
 * it across the projects it's in, whoever has it (My work's page on the
 * `release:#4.2` list), grouped by project, under an epic page's head: its
 * name, each project's date, the counts and progress; what's still open
 * pinned over the list. Its Timeline is a row per epic holding its issues
 * under their burn-up, against its first date. View offers Readiness;
 * Move to next release sits beside it.
 */
export function ReleasePageContainer({
  pageId,
  releaseKey,
}: {
  pageId: string;
  releaseKey: string;
}) {
  const now = useNow();
  const list = releaseList(releaseKey);
  const release = useReleaseAcross({ releaseKey, now });
  const linkFor = useIssueLinks();
  const progress = release.page?.progress;
  return (
    <IssuesPageContainer
      key={pageId}
      viewId={pageId}
      title={release.name}
      list={list}
      withPeople
      byProject
      storageKey={`relay.${pageId}`}
      loading="Loading the release’s issues…"
      empty={RELEASE_EMPTY}
      head={{
        head: (
          <PageHeadPresenter
            title={release.name}
            mark="release"
            summary={release.head}
            linkFor={linkFor}
          />
        ),
        progress: progress && progress.total > 0 && (
          <EpicProgressPresenter {...epicProgressView(progress)} />
        ),
      }}
      pinned={release.pinned}
      ownGrouping={READINESS_GROUPING}
      tools={RELEASE_TOOLS}
      burnupLine
      timeline={(list, shown) => (
        <ReleaseRoadmapContainer
          releaseKey={releaseKey}
          name={release.name}
          date={release.page?.first ?? null}
          linkFor={linkFor}
          list={list}
          shown={shown}
        />
      )}
    />
  );
}
