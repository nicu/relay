import { useState } from 'react';
import { runCommand } from '../hooks/useCommands';
import { useProjectChecklist } from '../hooks/useProjectChecklist';
import { useStore } from '../hooks/useStore';
import { SetupProjectsPresenter } from '../presenters/SetupProjectsPresenter';
import { SetupWaitingPresenter } from '../presenters/SetupWaitingPresenter';
import { PickerListContainer } from './PickerListContainer';

/**
 * The Projects setup step (docs/plans/setup.md): every project the user can
 * browse, the followed ones checked; Continue follows the checked ones.
 */
export function SetupProjectsContainer() {
  const projects = useStore('jira.projectList');
  const followed = useStore('projects.followed');
  const [chosen, setChosen] = useState(() => new Set(followed));
  const checklist = useProjectChecklist(projects ?? [], chosen, setChosen);

  if (!projects)
    return (
      <SetupWaitingPresenter
        title="Finding your projects"
        lead="Reading the projects you can see in Jira."
      />
    );

  return (
    <SetupProjectsPresenter
      lead={
        followed.length > 0
          ? 'Relay shows the work in the projects you follow, besides your own issues.'
          : 'None of your Jira issues point to a project yet. Pick the projects whose work you want to see; you can change this in Settings › Projects.'
      }
      search={checklist.search}
      list={<PickerListContainer label="Projects" fill {...checklist.list} />}
      count={checklist.count}
      onAll={checklist.onAll}
      onNone={checklist.onNone}
      onSkip={() => runCommand('setup.skip', { step: 'projects' })}
      onContinue={async () => {
        await runCommand('projects.setFollowed', {
          keys: projects
            .filter((project) => chosen.has(project.key))
            .map((project) => project.key),
        });
        await runCommand('setup.complete', { step: 'projects' });
      }}
    />
  );
}
