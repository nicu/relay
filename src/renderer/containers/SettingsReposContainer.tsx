import { useEffect, useState } from 'react';
import type { RepoMap, RepoStatus } from '../../shared/assistant';
import { runCommand } from '../hooks/useCommands';
import { useMenuButton } from '../hooks/useContextMenu';
import { SettingsListPresenter } from '../presenters/SettingsListPresenter';
import { Text } from '../primitives';
import type { SettingsConfirm } from './SettingsConfirmContainer';
import { SettingsRepoKeyContainer } from './SettingsRepoKeyContainer';

const STATUS: Record<RepoStatus, string> = {
  ok: 'Git repository',
  'not-git': 'Not a git repository',
  missing: 'Folder missing',
};

const pick = (project: string) =>
  void runCommand('assistant.pickRepo', { project });

/**
 * Linked repositories (preference `repos`): each project's folder and its
 * state, Change and Remove; Link a repository… offers the projects the
 * stored issues belong to, or a key typed in.
 */
export function SettingsReposContainer({
  repos,
  projects,
  onConfirm,
}: {
  repos: RepoMap;
  /** Projects the stored issues belong to. */
  projects: string[];
  onConfirm: (confirm: SettingsConfirm) => void;
}) {
  const menu = useMenuButton();
  const [statuses, setStatuses] = useState<Record<string, RepoStatus>>({});
  const [typing, setTyping] = useState(false);

  // Checked again whenever a link changes.
  const linked = JSON.stringify(repos);
  useEffect(() => {
    let current = true;
    void runCommand('assistant.repoStatus', undefined).then((next) => {
      if (current && next) setStatuses(next);
    });
    return () => {
      current = false;
    };
  }, [linked]);

  const entries = Object.entries(repos).sort(([a], [b]) => a.localeCompare(b));
  const unlinked = projects.filter((project) => !Object.hasOwn(repos, project));

  return (
    <SettingsListPresenter
      empty="No repositories yet. Link a project to the folder holding its code."
      items={entries.map(([project, folder]) => {
        const status = statuses[project];
        return {
          id: project,
          name: <Text variant="rowTitle">{project}</Text>,
          meta: status ? `${folder} · ${STATUS[status]}` : folder,
          actions: [
            { label: 'Change…', onClick: () => pick(project) },
            {
              label: 'Remove',
              danger: true,
              onClick: () =>
                onConfirm({
                  title: `Unlink the repository for ${project}?`,
                  detail: `The Assistant can’t draft for ${project} until a repository is linked again. The folder itself stays as it is.`,
                  confirmLabel: 'Remove',
                  command: 'assistant.removeRepo',
                  params: { project },
                }),
            },
          ],
        };
      })}
      add={{
        label: 'Link a repository…',
        open: menu.open,
        buttonRef: menu.buttonRef,
        onClick: () =>
          void menu.show([
            ...unlinked.map((project) => ({
              label: project,
              run: () => pick(project),
            })),
            ...(unlinked.length ? [{ separator: true as const }] : []),
            { label: 'Other project…', run: () => setTyping(true) },
          ]),
      }}
      adding={
        typing ? (
          <SettingsRepoKeyContainer
            onPick={pick}
            onDone={() => setTyping(false)}
          />
        ) : undefined
      }
    />
  );
}
