import { plural } from '../../shared/format';
import { epicCount } from '../../shared/projects';
import { epicsAtRisk } from '../../shared/project-roadmap';
import { statusKind } from '../../shared/workflow';
import { openIssues } from '../hooks/openIssues';
import { useProjectRoadmap } from '../hooks/useProjectRoadmap';
import { useRailFolds } from '../hooks/useRailFolds';
import { runCommand } from '../hooks/useCommands';
import { IssueRailLayout } from '../layouts/IssueRailLayout';
import { RailListSectionPresenter } from '../presenters/RailListSectionPresenter';
import { IssueFieldsPresenter } from '../presenters/IssueFieldsPresenter';
import { RelatedRowPresenter } from '../presenters/RelatedRowPresenter';
import {
  type RelatedView,
  type ReleaseRowView,
  fieldRows,
  releaseView,
} from '../view-models/issueRail';
import { ReleaseRowPresenter } from '../presenters/ReleaseRowPresenter';
import { RailFoldsContext } from '../primitives';
import { issueTypeView } from '../view-models/issueRow';
import { RailListContainer } from './RailListContainer';

/**
 * A project's rail, as an epic's (`EpicRail`): its epics projected past
 * their target, the releases its issues ship in (a click opens the
 * release's page, across projects), then its Details (key, epics).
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
  const releases = (page?.releases ?? []).map(releaseView);
  const count = page && epicCount(page.epics);
  const folds = useRailFolds();
  return (
    <RailFoldsContext.Provider value={folds}>
      <IssueRailLayout>
        <RailListSectionPresenter
          testId="epics-at-risk"
          title="Epics at risk"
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
                void runCommand('release.open', { name: release.name })
              }
            />
          }
        />
        <IssueFieldsPresenter
          fields={fieldRows([
            { label: 'Key', value: projectKey },
            ...(count
              ? [
                  {
                    label: 'Epics',
                    value: `${plural(count.total, 'epic')}${count.done > 0 ? ` · ${count.done} done` : ''}`,
                  },
                ]
              : []),
          ])}
        />
      </IssueRailLayout>
    </RailFoldsContext.Provider>
  );
}
