import {
  batchNotice,
  type BatchMoveOutcome,
  type BatchOutcome,
} from '../../../shared/batch';
import type { CommandParams } from '../../../shared/commands';
import { runCommand } from '../useCommands';
import type { SetField } from './fieldMenu';

type ChangeMany =
  | 'issues.assignMany'
  | 'issues.setFieldMany'
  | 'issues.editListMany'
  | 'issues.moveMany';

/**
 * A change to several issues (a selection's field menu); what's left for a
 * window is showing how it went: the issues refused and why, until closed,
 * and the dialog for the first move whose screen wants more.
 */
export async function changeMany<K extends ChangeMany>(
  id: K,
  params: CommandParams<K>,
) {
  const outcome = (await runCommand(id, params)) as
    | (BatchOutcome & Partial<Pick<BatchMoveOutcome, 'asks'>>)
    | undefined;
  if (!outcome) return;
  const notice = batchNotice(outcome);
  if (notice) {
    void runCommand('app.toast', {
      message: notice,
      sticky: true,
      ...(outcome.changed.length > 0
        ? { action: { label: 'Undo', command: 'app.undo' as const } }
        : {}),
    });
  }
  const [first] = outcome.asks ?? [];
  if (first) {
    void runCommand('issues.moveWithFields', {
      key: first.key,
      statusId: first.statusId,
      prepared: { to: first.to, asks: first.asks },
    });
  }
}

/** A field menu's writer for all of `keys`: the menu read from one sets every one. */
export const setFieldOfAll =
  (keys: readonly string[]): SetField =>
  async ({ key: _key, ...edit }) => {
    await changeMany('issues.setFieldMany', { keys: [...keys], ...edit });
    return undefined;
  };
