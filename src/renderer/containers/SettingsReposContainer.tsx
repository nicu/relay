import { useEffect, useState } from 'react';
import type { Repository, RepoStatus } from '../../shared/assistant';
import { runCommand } from '../hooks/useCommands';
import { SettingsListPresenter } from '../presenters/SettingsListPresenter';
import type { SettingsConfirm } from './SettingsConfirmContainer';
import { SettingsRepoNameContainer } from './SettingsRepoNameContainer';

const STATUS: Record<RepoStatus, string> = {
  ok: 'Git repository',
  'not-git': 'Not a git repository',
  missing: 'Folder missing',
};

/**
 * Linked repositories (preference `repositories`): folders the Assistant
 * reads, each with its name (renamed in place), folder and its state,
 * Change… and Remove. Add a repository… asks for a folder. Nothing says
 * what a repository is for: a chat that can't tell which to read asks.
 */
export function SettingsReposContainer({
  repositories,
  onConfirm,
}: {
  repositories: Repository[];
  onConfirm: (confirm: SettingsConfirm) => void;
}) {
  const [statuses, setStatuses] = useState<Record<string, RepoStatus>>({});

  // Checked again whenever a folder changes.
  const folders = JSON.stringify(repositories.map((repo) => repo.path));
  useEffect(() => {
    let current = true;
    void runCommand('assistant.repositoryStatus', undefined).then((next) => {
      if (current && next) setStatuses(next);
    });
    return () => {
      current = false;
    };
  }, [folders]);

  return (
    <SettingsListPresenter
      empty="No repositories yet. Add a local clone of your code."
      items={repositories.map((repo) => {
        const status = statuses[repo.id];
        return {
          id: repo.id,
          name: (
            <SettingsRepoNameContainer
              id={repo.id}
              name={repo.name}
              taken={repositories
                .filter((other) => other.id !== repo.id)
                .map((other) => other.name)}
            />
          ),
          meta: status ? `${repo.path} · ${STATUS[status]}` : repo.path,
          actions: [
            {
              label: 'Change…',
              onClick: () =>
                void runCommand('assistant.pickRepositoryFolder', {
                  id: repo.id,
                }),
            },
            {
              label: 'Remove',
              danger: true,
              onClick: () =>
                onConfirm({
                  title: `Remove the repository “${repo.name}”?`,
                  detail:
                    'The Assistant stops reading it. The folder itself stays as it is.',
                  confirmLabel: 'Remove',
                  call: {
                    id: 'assistant.removeRepository',
                    params: { id: repo.id },
                  },
                }),
            },
          ],
        };
      })}
      add={{
        label: 'Add a repository…',
        onClick: () => void runCommand('assistant.addRepository', undefined),
      }}
    />
  );
}
