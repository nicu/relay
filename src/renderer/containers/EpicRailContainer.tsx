import type { IssueDetails } from '../../shared/data/queries';
import { epicIssuesLoading, useEpicPage } from '../data/useEpicPage';
import { useIssueDetails } from '../data/useIssueDetails';
import { runCommand } from '../hooks/useCommands';
import { useLoaderVisible } from '../hooks/useLoaderVisible';
import { useNow } from '../hooks/useNow';
import { useRailFieldEditor } from '../hooks/useRailFieldEditor';
import { RailListSectionPresenter } from '../presenters/RailListSectionPresenter';
import { ReleaseRowPresenter } from '../presenters/ReleaseRowPresenter';
import {
  type ReleaseRowView,
  epicFieldViews,
  releaseView,
} from '../view-models/issueRail';
import { Loader } from '../primitives';
import { EpicDecisionsContainer } from './EpicDecisionsContainer';
import { IssueRailSectionsContainer } from './IssueRailSectionsContainer';
import { RailListContainer } from './RailListContainer';

/**
 * An epic page's own pane (`PageSidePanelContainer`): its rail, once the epic
 * has loaded.
 */
export function EpicRailContainer({ issueKey }: { issueKey: string }) {
  const details = useIssueDetails(issueKey);
  const data = details.data;
  const phase = useLoaderVisible(
    !data && (details.status === 'loading' || details.refreshing),
  );
  if (!data || phase !== 'content') {
    return phase === 'loader' ? (
      <Loader size="panel" label="Loading epic…" />
    ) : null;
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
  // While its issues load for the first time, as the page does.
  const phase = useLoaderVisible(epicIssuesLoading(epic));
  if (phase !== 'content') {
    return phase === 'loader' ? (
      <Loader size="panel" label="Loading epic’s issues…" />
    ) : null;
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
          <RailListSectionPresenter
            testId="issue-releases"
            title="Releases"
            count={releases.length}
            list={
              <RailListContainer<ReleaseRowView>
                items={releases}
                getKey={(release) => release.name}
                getLabel={(release) => release.name}
                label="Releases"
                renderItem={(release, state) => (
                  <ReleaseRowPresenter
                    testId={{ id: 'release-row', 'data-release': release.name }}
                    release={release}
                    title={`Open ${release.name}, across projects`}
                    focused={state.focused}
                  />
                )}
                onOpen={(release) =>
                  void runCommand('releases.open', { name: release.name })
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
