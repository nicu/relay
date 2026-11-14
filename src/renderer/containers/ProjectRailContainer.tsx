import { plural } from '../../shared/format';
import { PROJECT_PAGE } from '../../shared/pages';
import { epicCount } from '../../shared/projects';
import { epicsAtRisk } from '../../shared/project-roadmap';
import { statusKind } from '../../shared/workflow';
import { openIssues } from '../hooks/openIssues';
import { useProjectRoadmap } from '../hooks/useProjectRoadmap';
import { useRailFolds } from '../hooks/useRailFolds';
import { runCommand } from '../hooks/useCommands';
import { useIssueFilters } from '../hooks/useIssueFilters';
import { useStore } from '../hooks/useStore';
import { IssueRailLayout } from '../layouts/IssueRailLayout';
import {
  EpicsAtRiskPresenter,
  IssueFieldsPresenter,
  RelatedRowPresenter,
  type RelatedView,
  IssueReleasesPresenter,
  ReleaseRowPresenter,
  type ReleaseView,
} from '../presenters/IssueRailPresenter';
import { RailFoldsContext } from '../primitives';
import { releaseView } from '../view-models/issueRail';
import { issueTypeView } from '../view-models/issueRow';
import { RailListContainer } from './RailListContainer';
import { ReleaseNotesContainer } from './ReleaseNotesContainer';

/**
 * A project's rail, as an epic's (`EpicRail`): its epics projected past
 * their target, the releases its issues ship in, then its Details (key,
 * epics, whether it's followed).
 */
export function ProjectRailContainer({ projectKey }: { projectKey: string }) {
  const { page: read, roadmap } = useProjectRoadmap(projectKey);
  const page = read.data;
  // Projected past their target, latest first.
  const epics = new Map(
    page?.epics.map((entry) => [entry.epic.key, entry.epic]),
  );
  const atRisk = (roadmap ? epicsAtRisk(roadmap) : []).flatMap(
    (row): RelatedView[] => {
      const epic = epics.get(row.key);
      return epic
        ? [
            {
              key: epic.key,
              summary: epic.summary,
              status: statusKind(epic.status),
              type: issueTypeView(epic.type),
              relation: `+${row.weeksLate ?? 0} wk`,
            },
          ]
        : [];
    },
  );
  const followed = useStore('projects.followed')?.includes(projectKey);
  const releases = (page?.releases ?? []).map(releaseView);
  // The releases its page shows: selected rows.
  const shownReleases = useIssueFilters(PROJECT_PAGE + projectKey).filters
    .release;
  const count = page && epicCount(page.epics);
  const folds = useRailFolds();
  return (
    <RailFoldsContext.Provider value={folds}>
      <IssueRailLayout>
        <EpicsAtRiskPresenter
          count={atRisk.length}
          list={
            <RailListContainer<RelatedView>
              items={atRisk}
              getKey={(item) => item.key}
              getLabel={(item) => item.summary}
              label="Epics at risk"
              renderItem={(item, state) => (
                <RelatedRowPresenter item={item} focused={state.focused} />
              )}
              onOpen={(item) => openIssues([item.key])}
            />
          }
        />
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
                  page: PROJECT_PAGE + projectKey,
                  name: release.name,
                })
              }
            />
          }
        />
        {shownReleases?.length === 1 && (
          <ReleaseNotesContainer
            projectKey={projectKey}
            release={shownReleases[0]}
          />
        )}
        <IssueFieldsPresenter
          fields={[
            { label: 'Key', value: projectKey },
            ...(count
              ? [
                  {
                    label: 'Epics',
                    value: `${plural(count.total, 'epic')}${count.done > 0 ? ` · ${count.done} done` : ''}`,
                  },
                ]
              : []),
            {
              label: 'Followed',
              value: followed ? 'Following' : 'Not followed',
              onChange: () =>
                void runCommand(
                  followed ? 'projects.unfollow' : 'projects.follow',
                  { key: projectKey },
                ),
            },
          ]}
        />
      </IssueRailLayout>
    </RailFoldsContext.Provider>
  );
}
