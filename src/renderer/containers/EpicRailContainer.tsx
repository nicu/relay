import type { IssueDetails } from '../../shared/data/queries';
import { epicPage } from '../../shared/pages';
import { epicIssuesLoading, useEpicPage } from '../data/useEpicPage';
import { useIssueDetails } from '../data/useIssueDetails';
import { runCommand } from '../hooks/useCommands';
import { useIssueFilters } from '../hooks/useIssueFilters';
import { useLoaderVisible } from '../hooks/useLoaderVisible';
import { useNow } from '../hooks/useNow';
import { useRailFieldEditor } from '../hooks/useRailFieldEditor';
import {
  IssueReleasesPresenter,
  ReleaseRowPresenter,
  type ReleaseView,
} from '../presenters/IssueRailPresenter';
import { Loader } from '../primitives';
import { epicFieldViews, releaseView } from '../view-models/issueRail';
import { EpicDecisionsContainer } from './EpicDecisionsContainer';
import { IssueRailSectionsContainer } from './IssueRailSectionsContainer';
import { RailListContainer } from './RailListContainer';

/**
 * An epic page's own pane (`EpicPanelContainer`): its rail, once the epic
 * has loaded.
 */
export function EpicRailContainer({ issueKey }: { issueKey: string }) {
  const details = useIssueDetails(issueKey);
  const data = details.data;
  const phase = useLoaderVisible(
    !data && (details.status === 'loading' || details.refreshing),
  );
  if (!data || phase !== 'content') {
    return phase === 'loader' ? <Loader size="panel" label="Loading…" /> : null;
  }
  return <EpicRail key={issueKey} issueKey={issueKey} data={data} />;
}

/**
 * An epic's rail: its issues' releases (a click shows that release's issues
 * on the epic's page), its decision record, then its own fields.
 */
export function EpicRail({
  issueKey,
  data,
}: {
  issueKey: string;
  data: IssueDetails;
}) {
  const epic = useEpicPage(issueKey);
  const now = useNow();
  const editor = useRailFieldEditor(issueKey);
  // The releases its page shows: selected rows.
  const shownReleases = useIssueFilters(epicPage(issueKey)).filters.release;
  // While its issues load for the first time, as the page does.
  const phase = useLoaderVisible(epicIssuesLoading(epic));
  if (phase !== 'content') {
    return phase === 'loader' ? <Loader size="panel" label="Loading…" /> : null;
  }
  const releases = (epic.data?.releases ?? []).map(releaseView);
  return (
    <IssueRailSectionsContainer
      issueKey={issueKey}
      data={data}
      fields={epicFieldViews(
        data,
        {
          change: (command) => () =>
            void runCommand(command, { key: issueKey }),
          editor,
        },
        now,
      )}
      lead={
        <>
          <IssueReleasesPresenter
            count={releases.length}
            list={
              <RailListContainer<ReleaseView>
                items={releases}
                getKey={(release) => release.name}
                getLabel={(release) => release.name}
                label="Releases"
                selected={shownReleases}
                renderItem={(release, state) => (
                  <ReleaseRowPresenter
                    release={release}
                    focused={state.focused}
                    selected={state.selected}
                    interactive
                  />
                )}
                onOpen={(release) =>
                  void runCommand('issues.showRelease', {
                    page: epicPage(issueKey),
                    name: release.name,
                  })
                }
              />
            }
          />
          <EpicDecisionsContainer epicKey={issueKey} />
        </>
      }
    />
  );
}
