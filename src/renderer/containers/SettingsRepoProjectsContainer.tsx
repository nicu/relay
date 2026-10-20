import type { Repository } from '../../shared/assistant';
import { runCommand } from '../hooks/useCommands';
import { useMenuButton } from '../hooks/useContextMenu';
import { SettingsSelectPresenter } from '../presenters/SettingsSelectPresenter';

/** Ticks one project on or off for a repository. */
export function toggleRepoProject(repo: Repository, project: string) {
  const projects = repo.projects.includes(project)
    ? repo.projects.filter((one) => one !== project)
    : [...repo.projects, project];
  void runCommand('assistant.updateRepository', {
    id: repo.id,
    change: { projects },
  });
}

/**
 * The Jira projects a repository serves: a menu of the stored issues'
 * projects and its own, each ticked or not, and Other project… to type a
 * key.
 */
export function SettingsRepoProjectsContainer({
  repo,
  known,
  onOther,
}: {
  repo: Repository;
  /** Projects the stored issues belong to. */
  known: string[];
  onOther: () => void;
}) {
  const menu = useMenuButton();
  const all = [...new Set([...known, ...repo.projects])].sort((a, b) =>
    a.localeCompare(b),
  );
  return (
    <SettingsSelectPresenter
      label={`${repo.name} projects`}
      value={repo.projects.length ? repo.projects.join(', ') : 'No project'}
      open={menu.open}
      buttonRef={menu.buttonRef}
      onOpen={() =>
        void menu.show([
          ...all.map((project) => ({
            label: project,
            checked: repo.projects.includes(project),
            run: () => toggleRepoProject(repo, project),
          })),
          ...(all.length ? [{ separator: true as const }] : []),
          { label: 'Other project…', run: onOther },
        ])
      }
    />
  );
}
