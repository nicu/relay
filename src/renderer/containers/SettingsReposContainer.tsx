import { useEffect, useState } from 'react';
import type { Repository, RepoStatus } from '../../shared/assistant';
import { runCommand } from '../hooks/useCommands';
import { useMenuButton } from '../hooks/useContextMenu';
import { SettingsListPresenter } from '../presenters/SettingsListPresenter';
import { SettingsRepoMappingPresenter } from '../presenters/SettingsRepoMappingPresenter';
import type { SettingsConfirm } from './SettingsConfirmContainer';
import { SettingsRepoKeyContainer } from './SettingsRepoKeyContainer';
import { SettingsRepoNameContainer } from './SettingsRepoNameContainer';
import {
  SettingsRepoProjectsContainer,
  toggleRepoProject,
} from './SettingsRepoProjectsContainer';
import { SettingsRepoRoleContainer } from './SettingsRepoRoleContainer';
import { SettingsTextContainer } from './SettingsTextContainer';

const STATUS: Record<RepoStatus, string> = {
  ok: 'Git repository',
  'not-git': 'Not a git repository',
  missing: 'Folder missing',
};

const list = (text: string) =>
  text
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);

const add = (projects?: string[]) =>
  void runCommand(
    'assistant.addRepository',
    projects ? { projects } : undefined,
  );

/**
 * Linked repositories (preference `repositories`): each one's name (renamed
 * in place), folder and its state, role, the projects it serves, the
 * components and labels that point to it, Change… and Remove. Add a
 * repository… offers the stored issues' projects, another typed in, or none,
 * then asks for the folder.
 */
export function SettingsReposContainer({
  repositories,
  projects,
  onConfirm,
}: {
  repositories: Repository[];
  /** Projects the stored issues belong to. */
  projects: string[];
  onConfirm: (confirm: SettingsConfirm) => void;
}) {
  const menu = useMenuButton();
  const [statuses, setStatuses] = useState<Record<string, RepoStatus>>({});
  /** Where a project key is being typed: 'add' (a new repository) or a repository's id. */
  const [typing, setTyping] = useState<string | null>(null);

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

  const served = new Set(repositories.flatMap((repo) => repo.projects));
  const unserved = projects.filter((project) => !served.has(project));

  return (
    <SettingsListPresenter
      empty="No repositories yet. Add the local clone of a project’s code."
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
          controls: <SettingsRepoRoleContainer repo={repo} />,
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
                  command: 'assistant.removeRepository',
                  params: { id: repo.id },
                }),
            },
          ],
          detail: (
            <SettingsRepoMappingPresenter
              fields={[
                {
                  label: 'Projects',
                  control: (
                    <SettingsRepoProjectsContainer
                      repo={repo}
                      known={projects}
                      onOther={() => setTyping(repo.id)}
                    />
                  ),
                },
                {
                  label: 'Components',
                  control: (
                    <SettingsTextContainer
                      label={`${repo.name} components`}
                      value={repo.components.join(', ')}
                      placeholder="e.g. Checkout, Payments"
                      onSave={(text) =>
                        void runCommand('assistant.updateRepository', {
                          id: repo.id,
                          change: { components: list(text) },
                        })
                      }
                    />
                  ),
                },
                {
                  label: 'Labels',
                  control: (
                    <SettingsTextContainer
                      label={`${repo.name} labels`}
                      value={repo.labels.join(', ')}
                      placeholder="e.g. storefront"
                      onSave={(text) =>
                        void runCommand('assistant.updateRepository', {
                          id: repo.id,
                          change: { labels: list(text) },
                        })
                      }
                    />
                  ),
                },
              ]}
              after={
                typing === repo.id ? (
                  <SettingsRepoKeyContainer
                    pickLabel="Add project"
                    onPick={(project) => {
                      if (!repo.projects.includes(project))
                        toggleRepoProject(repo, project);
                    }}
                    onDone={() => setTyping(null)}
                  />
                ) : undefined
              }
            />
          ),
        };
      })}
      add={{
        label: 'Add a repository…',
        open: menu.open,
        buttonRef: menu.buttonRef,
        onClick: () =>
          void menu.show([
            ...unserved.map((project) => ({
              label: `For ${project}`,
              run: () => add([project]),
            })),
            ...(unserved.length ? [{ separator: true as const }] : []),
            { label: 'For another project…', run: () => setTyping('add') },
            { label: 'Without a project', run: () => add() },
          ]),
      }}
      adding={
        typing === 'add' ? (
          <SettingsRepoKeyContainer
            onPick={(project) => add([project])}
            onDone={() => setTyping(null)}
          />
        ) : undefined
      }
    />
  );
}
