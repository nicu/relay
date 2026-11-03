import { plural } from '../../shared/format';
import { useProjectPage } from '../data/useProjectPage';
import { runCommand } from '../hooks/useCommands';
import { useStore } from '../hooks/useStore';
import { IssueRailLayout } from '../layouts/IssueRailLayout';
import {
  IssueFieldsPresenter,
  IssueReleasesPresenter,
  ReleaseRowPresenter,
  type ReleaseView,
} from '../presenters/IssueRailPresenter';
import { releaseView } from '../view-models/issueRail';
import { RailListContainer } from './RailListContainer';

/**
 * A project's rail, as an epic's (`EpicRail`): the releases its issues ship
 * in, then its Details (key, epics, whether it's followed).
 */
export function ProjectRailContainer({ projectKey }: { projectKey: string }) {
  const page = useProjectPage(projectKey).data;
  const followed = useStore('projects.followed')?.includes(projectKey);
  const releases = (page?.releases ?? []).map(releaseView);
  const epics = page?.epics;
  return (
    <IssueRailLayout>
      <IssueReleasesPresenter
        count={releases.length}
        list={
          <RailListContainer<ReleaseView>
            items={releases}
            getKey={(release) => release.name}
            getLabel={(release) => release.name}
            label="Releases"
            renderItem={(release) => <ReleaseRowPresenter release={release} />}
          />
        }
      />
      <IssueFieldsPresenter
        fields={[
          { label: 'Key', value: projectKey },
          ...(epics
            ? [
                {
                  label: 'Epics',
                  value: `${plural(epics.total, 'epic')}${epics.done > 0 ? ` · ${epics.done} done` : ''}`,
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
  );
}
