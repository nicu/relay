// An epic's decision record (docs/plans/decision-record.md): `decisions.add`,
// `decisions.change` and `decisions.delete`, each with explicit targets, over
// the local-only mutations `decisionAdd`, `decisionEdit`, `decisionRemove`.
// A change from a window is the user's own action, an undo step; MCP and
// automation aren't recorded. Nothing reaches Jira.

import { newDecisionId } from '../../shared/decisions';
import type { AppContext } from '../core/context';
import type { Write } from '../data/mutations';

export function registerDecisions(
  context: AppContext,
  { write }: { write: Write },
) {
  const { commands } = context;

  commands.handle('decisions.add', (params, origin) => {
    const id = newDecisionId();
    write('decisionAdd', { ...params, id }, { record: !!origin.window });
    return { id };
  });
  commands.handle('decisions.change', (params, origin) => {
    write('decisionEdit', params, { record: !!origin.window });
  });
  commands.handle('decisions.delete', ({ id }, origin) => {
    write('decisionRemove', { id }, { record: !!origin.window });
  });
}
