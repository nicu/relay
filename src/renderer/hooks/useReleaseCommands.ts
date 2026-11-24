import type { SelectionField } from '../../shared/commands';
import { runCommand, useCommandHandler } from './useCommands';
import { currentPaletteSelection } from './usePaletteContext';

/** The issues a selection command acts on: its own, else the page's selection. */
const targets = (params: SelectionField | undefined) =>
  params?.keys ??
  (params?.key ? [params.key] : (currentPaletteSelection()?.issueKeys ?? []));

const toast = (message: string) => void runCommand('app.toast', { message });

/**
 * The shown release's window commands (a project page filtered to one
 * release, or a release's own page across projects: no `project`): each
 * resolves the page's selection, then runs the `main` command that takes
 * explicit targets (releases.moveToNext, addIssues, reopen, copyNotes), so
 * ⌘K, shortcuts and buttons do the same.
 */
export function useReleaseCommands(
  release: { project?: string; name: string } | null,
) {
  const shown = release !== null;
  useCommandHandler(
    'releases.moveToNextSelected',
    (params) => {
      if (!release) return;
      const keys = targets(params);
      if (keys.length === 0) return;
      void runCommand('releases.moveToNext', {
        keys,
        project: release.project,
        release: release.name,
      }).then((result) => {
        if (result && result.to === null)
          toast(`No release after ${release.name} to move to.`);
      });
    },
    shown,
  );
  useCommandHandler(
    'releases.addSelected',
    (params) => {
      if (!release) return;
      const keys = targets(params);
      if (keys.length === 0) return;
      void runCommand('releases.add', { keys, release: release.name });
    },
    shown,
  );
  useCommandHandler(
    'releases.reopenSelected',
    (params) => {
      const key = params?.key ?? targets(undefined)[0];
      if (!key) return;
      void runCommand('releases.reopen', { key }).then((result) => {
        if (!result) return;
        if (!result.to) {
          if (result.reason) toast(result.reason);
          return;
        }
        // The move wants more (a field, a worklog): the move dialog asks.
        if (result.outcome?.state === 'asks')
          void runCommand('issues.moveWithFields', {
            key,
            statusId: result.to.id,
          });
      });
    },
    shown,
  );
  useCommandHandler(
    'releases.copyNotesSelected',
    () => {
      if (!release) return;
      void runCommand('releases.copyNotes', {
        project: release.project,
        release: release.name,
      });
    },
    shown,
  );
}
