// Change sets (docs/plans/change-sets.md): `changes.propose`,
// `changes.apply` and `changes.dismiss`. A change from a window is the
// user's own action, an undo step; MCP and automation aren't recorded.

import type { AppContext } from '../core/context';
import { captureAttachCalls } from '../browser/capture-hub';
import { createChangeSets, type ChangeSets } from '../data/change-sets';
import type { Write } from '../data/mutations';
import type { Queries } from '../data/queries';
import type { ChangeSetRepository } from '../db/change-sets';
import type { Topic } from '../../shared/data/topics';
import { errorMessage } from '../../shared/errors';

export function registerChangeSets(
  context: AppContext,
  deps: {
    write: Write;
    queries: Queries;
    repo: ChangeSetRepository;
    changed: (touched: Topic[]) => void;
  },
): ChangeSets {
  const { commands, stores, captures } = context;
  const changeSets = createChangeSets({
    ...deps,
    commands,
    projects: () => stores.get('jira.projects'),
    captureCalls: (id, key) => captureAttachCalls(captures.store, id, key),
  });

  // A proposal that fails to store is the app's error, not the proposer's.
  const propose: ChangeSets['propose'] = (params) => {
    try {
      return changeSets.propose(params);
    } catch (error) {
      context.errors.record({
        source: params.source.kind === 'mcp' ? 'mcp' : 'assistant',
        command: 'changes.propose',
        message: `Changes from ${params.source.label} couldn’t be kept for review: ${errorMessage(error)}`,
      });
      throw error;
    }
  };

  commands.handle('changes.propose', (params) => propose(params));
  commands.handle('changes.apply', (params, origin) =>
    changeSets.apply(params, !!origin.window),
  );
  commands.handle('changes.dismiss', ({ id }, origin) =>
    changeSets.dismiss(id, !!origin.window),
  );
  return { ...changeSets, propose };
}
