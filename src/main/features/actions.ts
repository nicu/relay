// The one executor as a command (docs/actions.md): `actions.run` runs any
// action the way a rule's, a playbook's or a change set's does.

import { actionProblem, type Action } from '../../shared/actions';
import type { AppContext } from '../core/context';
import type { Write } from '../data/mutations';
import { runQuery, type Queries } from '../data/queries';
import { createActionResolver } from '../actions/resolve';

export function registerActions(
  context: AppContext,
  deps: { write: Write; queries: Queries },
) {
  const { commands } = context;
  const actions = createActionResolver({ queries: deps.queries, commands });

  commands.handle('actions.run', async ({ action }, origin) => {
    const problem = actionProblem(action);
    if (problem) throw new Error(problem);
    const win = origin.window;
    const checked = action as Action;
    // A move goes as the user's: along its route, its screen's asks to the dialog.
    if (checked.kind === 'move') {
      const { key, to } = checked;
      const fields = runQuery(deps.queries, 'issueFields', { key }).data;
      if (!fields) throw new Error(`${key} isn’t stored here.`);
      const status = fields.statusChoices.find((one) =>
        to.id
          ? one.id === to.id
          : one.name.toLowerCase() === to.name?.toLowerCase(),
      );
      if (!status) {
        throw new Error(
          `${key} can’t move to ${to.name ?? to.id ?? 'that status'}; it can move to ${fields.statusChoices.map((one) => one.name).join(', ')}.`,
        );
      }
      const moved = await commands.run(
        'issues.move',
        { key, statusId: status.id },
        win,
      );
      return moved ?? { state: 'done' as const };
    }
    const resolved = await actions.resolve(checked);
    if ('error' in resolved) throw new Error(resolved.error);
    if ('call' in resolved) {
      deps.write(resolved.call.mutation, resolved.call.params as never, {
        record: !!win,
      });
    } else {
      await commands.run(
        resolved.command.id,
        resolved.command.params as never,
        win,
      );
    }
    return { state: 'done' as const };
  });
}
