import { useRef, useState, type KeyboardEvent } from 'react';
import { matchIn } from '../../shared/text-match';
import { runCommand } from '../hooks/useCommands';
import { useStore } from '../hooks/useStore';
import { SetupProjectsPresenter } from '../presenters/SetupProjectsPresenter';
import { SetupWaitingPresenter } from '../presenters/SetupWaitingPresenter';
import { PickerListContainer } from './PickerListContainer';
import type { VirtualListHandle } from './VirtualListContainer';

/**
 * The Projects setup step (docs/plans/setup.md): every project the user can
 * browse, the followed ones checked; Continue follows the checked ones.
 */
export function SetupProjectsContainer() {
  const projects = useStore('jira.projectList');
  const followed = useStore('projects.followed');
  const [chosen, setChosen] = useState(() => new Set(followed));
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const list = useRef<VirtualListHandle>(null);

  if (!projects)
    return (
      <SetupWaitingPresenter
        title="Finding your projects"
        lead="Reading the projects you can see in Jira."
      />
    );

  const shown = projects.filter(
    (project) =>
      matchIn(project.key, query) !== undefined ||
      matchIn(project.name, query) !== undefined,
  );
  const toggle = (key: string) =>
    setChosen((was) => {
      const next = new Set(was);
      if (!next.delete(key)) next.add(key);
      return next;
    });
  // All and None act on what the search shows.
  const setShown = (on: boolean) =>
    setChosen((was) => {
      const next = new Set(was);
      for (const project of shown)
        if (on) next.add(project.key);
        else next.delete(project.key);
      return next;
    });

  const count = projects.filter((project) => chosen.has(project.key)).length;
  return (
    <SetupProjectsPresenter
      lead={
        followed.length > 0
          ? 'Relay shows the work in the projects you follow, besides your own issues.'
          : 'None of your Jira issues point to a project yet. Pick the projects whose work you want to see; you can change this with Run Setup….'
      }
      search={{
        value: query,
        onChange: setQuery,
        inputRef,
        onKeyDown: (event: KeyboardEvent<HTMLInputElement>) => {
          if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
          event.preventDefault();
          list.current?.focus();
        },
      }}
      list={
        <PickerListContainer
          label="Projects"
          fill
          groups={[
            {
              options: shown.map((project) => ({
                id: project.key,
                label: project.name,
                meta: project.key,
                checked: chosen.has(project.key),
              })),
            },
          ]}
          onToggle={toggle}
          handleRef={list}
          onTypeKey={() => inputRef.current?.focus()}
        />
      }
      count={`${count} of ${projects.length} projects`}
      onAll={() => setShown(true)}
      onNone={() => setShown(false)}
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
