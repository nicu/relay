import { releaseList } from '../../shared/data/queries';
import { RELEASE_EMPTY } from '../../shared/pages';
import { useIssueList } from '../data/useIssueList';
import { useIssueLinks } from '../hooks/useIssueLinks';
import { useNow } from '../hooks/useNow';
import { useReleaseAcross } from '../hooks/useReleaseAcross';
import { EpicHeadPresenter } from '../presenters/EpicHeadPresenter';
import { EpicProgressPresenter } from '../presenters/EpicProgressPresenter';
import { epicProgressView } from '../view-models/epicPage';
import { IssuesPageContainer } from './IssuesPageContainer';
import { ReleaseRoadmapContainer } from './ReleaseRoadmapContainer';

/**
 * A release's page (`release:#4.2`, docs/plans/releases.md): every issue in
 * it across the projects it's in, whoever has it (My work's page on the
 * `release:#4.2` list), grouped by project, under an epic page's head: its
 * name, each project's date, the counts and progress; what's still open
 * pinned over the list. Its Timeline is a row per epic holding its issues
 * under their burn-up, against its first date.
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
  const issues = useIssueList(list).data;
  const release = useReleaseAcross({ releaseKey, issues, now });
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
      storageKey="relay.release"
      loading="Loading the release’s issues"
      empty={RELEASE_EMPTY}
      head={{
        head: (
          <EpicHeadPresenter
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
