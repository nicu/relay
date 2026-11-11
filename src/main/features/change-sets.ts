// Change sets (docs/plans/change-sets.md): `changes.propose`,
// `changes.apply` and `changes.dismiss`. A change from a window is the
// user's own action, an undo step; MCP and automation aren't recorded.

import type { AppContext } from '../core/context';
import { createChangeSets, type ChangeSets } from '../data/change-sets';
import type { Write } from '../data/mutations';
import type { Queries } from '../data/queries';
import type { ChangeSetRepository } from '../db/change-sets';
import type { Topic } from '../../shared/data/topics';

export function registerChangeSets(
  context: AppContext,
  deps: {
    write: Write;
    queries: Queries;
    repo: ChangeSetRepository;
    changed: (touched: Topic[]) => void;
  },
): ChangeSets {
  const { commands, stores } = context;
  const changeSets = createChangeSets({
    ...deps,
    commands,
    projects: () => stores.get('jira.projects'),
  });

  commands.handle('changes.propose', (params) => changeSets.propose(params));
  commands.handle('changes.apply', (params, origin) =>
    changeSets.apply(params, !!origin.window),
  );
  commands.handle('changes.dismiss', ({ id }, origin) =>
    changeSets.dismiss(id, !!origin.window),
  );
  return changeSets;
}
