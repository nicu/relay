import { useMemo } from 'react';
import { plural } from '../../shared/format';
import { issueKeyProject } from '../../shared/issue-key';
import { RELEASE_PAGE, releaseKeyName } from '../../shared/pages';
import { useReleasePage } from '../data/useReleasePage';
import { runCommand } from '../hooks/useCommands';
import { useIssueFilters } from '../hooks/useIssueFilters';
import { useNow } from '../hooks/useNow';
import { useRailFolds } from '../hooks/useRailFolds';
import { useStore } from '../hooks/useStore';
import { IssueRailLayout } from '../layouts/IssueRailLayout';
import { IssueFieldsPresenter } from '../presenters/IssueFieldsPresenter';
import { ReleaseRowPresenter } from '../presenters/ReleaseRowPresenter';
import { RailListSectionPresenter } from '../presenters/RailListSectionPresenter';
import { fieldRows } from '../view-models/issueRail';
import {
  type ReleaseProjectView,
  acrossReadiness,
  releaseProjectViews,
} from '../view-models/releaseReadiness';
import { RailFoldsContext } from '../primitives';
import { RailListContainer } from './RailListContainer';
import { ReleaseNotesContainer } from './ReleaseNotesContainer';

/**
 * A release page's rail: the projects it's in (a click shows only that
 * project's issues, the page's Project filter), its notes across projects,
 * then its Details.
 */
export function ReleaseRailContainer({ releaseKey }: { releaseKey: string }) {
  const pageId = RELEASE_PAGE + releaseKey;
  const page = useReleasePage(releaseKey).data;
  const now = useNow();
  const known = useStore('jira.projectList');
  const names = useMemo(
    () => new Map((known ?? []).map((p) => [p.key, p.name])),
    [known],
  );
  const shown = useIssueFilters(pageId).filters.project;
  const folds = useRailFolds();
  if (!page) return null;
  const name = page.total ? page.name : releaseKeyName(releaseKey);
  const projects = releaseProjectViews(page, names, now);
  const spelling = new Map(page.projects.map((p) => [p.project, p.release]));
  return (
    <RailFoldsContext.Provider value={folds}>
      <IssueRailLayout>
        <RailListSectionPresenter
          testId="release-projects"
          title="Projects"
          count={projects.length}
          list={
            <RailListContainer<ReleaseProjectView>
              items={projects}
              getKey={(item) => item.project}
              getLabel={(item) => item.name}
              label="Projects"
              selected={shown}
              renderItem={(item, state) => (
                <ReleaseRowPresenter
                  testId={{
                    id: 'release-project-row',
                    'data-project': item.project,
                    'data-selected': state.selected ? 'true' : undefined,
                  }}
                  release={item}
                  title={
                    state.selected
                      ? 'Show every project again'
                      : `Show only ${item.name}’s issues`
                  }
                  focused={state.focused}
                  selected={state.selected}
                />
              )}
              onOpen={(item) => {
                const only = shown?.length === 1 && shown[0] === item.project;
                void runCommand('issues.setFilter', {
                  view: pageId,
                  field: 'project',
                  values: only ? [] : [item.project],
                });
              }}
            />
          }
        />
        {page.total > 0 && (
          <ReleaseNotesContainer
            release={name}
            notes={page.notes}
            readiness={acrossReadiness(page)}
            noteOf={(key) => {
              const project = issueKeyProject(key);
              return { project, release: spelling.get(project) ?? name };
            }}
            onCopy={() =>
              void runCommand('release.copyNotes', { release: name })
            }
          />
        )}
        <IssueFieldsPresenter
          fields={fieldRows([
            { label: 'Release', value: name },
            {
              label: 'Projects',
              value: plural(page.projects.length, 'project'),
            },
            ...(page.first
              ? [
                  {
                    label: 'Dates',
                    value:
                      page.first === page.last
                        ? page.first
                        : `${page.first} – ${page.last}`,
                  },
                ]
              : []),
          ])}
        />
      </IssueRailLayout>
    </RailFoldsContext.Provider>
  );
}
