import { runCommand } from '../hooks/useCommands';
import { useProjectChecklist } from '../hooks/useProjectChecklist';
import { useStore } from '../hooks/useStore';
import { ChecklistPresenter } from '../presenters/ChecklistPresenter';
import { SettingsActionsPresenter } from '../presenters/SettingsActionsPresenter';
import { PickerListContainer } from './PickerListContainer';

/**
 * Settings › Projects (docs/plans/projects.md): every project the user can
 * browse, the followed ones checked, as the Projects setup step shows them.
 * Each tick, All and None follows the checked ones at once
 * (`projects.setFollowed`).
 */
export function SettingsProjectsContainer() {
  const projects = useStore('jira.projectList');
  const followed = useStore('projects.followed');
  const connected = useStore('jira.connection').status === 'connected';
  // Followed keys of projects not listed (any more) stay followed.
  const checklist = useProjectChecklist(
    projects ?? [],
    new Set(followed),
    (keys) => void runCommand('projects.setFollowed', { keys: [...keys] }),
  );

  if (!projects)
    return (
      <SettingsActionsPresenter
        value={
          connected
            ? 'Reading the projects you can see in Jira…'
            : 'Connect to Jira to choose your projects.'
        }
      />
    );

  return (
    <ChecklistPresenter
      searchLabel="Search projects"
      search={checklist.search}
      list={
        <PickerListContainer
          label="Projects"
          inset
          autoFocus={false}
          {...checklist.list}
        />
      }
      count={checklist.count}
      onAll={checklist.onAll}
      onNone={checklist.onNone}
    />
  );
}
