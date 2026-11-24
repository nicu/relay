// Error log (docs/data-layer.md › Error log): the store, commands and upkeep
// around `context.errors`, which every source records into. Keeps
// `errors.unseen` for the sidebar, tells windows the `errors` topic changed,
// drops what is older than the keep window, and records the Assistant's
// failed turns from its store, so its worker needs no hook of its own.

import type { AssistantTurn } from '../../shared/assistant';
import { topics, type Topic } from '../../shared/data/topics';
import { errorReport } from '../../shared/errors';
import { keepWindow } from '../../shared/settings';
import type { AppContext } from '../core/context';

/** How often what is past the keep window goes. */
const PRUNE_EVERY = 60 * 60_000;

export function registerErrors(
  { commands, stores, errors, scope }: AppContext,
  { changed }: { changed: (topics: Topic[]) => void },
) {
  const { repository } = errors;

  stores.define('errors.unseen', repository.unseen());
  errors.onChange(() => {
    stores.set('errors.unseen', repository.unseen());
    changed([topics.errors()]);
  });

  // Kept for as long as other history is (Settings › Data › Keep history for).
  const prune = () => {
    const before = Date.now() - keepWindow(stores.get('app.preferences'));
    if (repository.prune(before) > 0) errors.changed();
  };
  prune();
  scope.interval(prune, PRUNE_EVERY).unref();

  commands.handle('errors.copy', async ({ id }, origin) => {
    const entry = repository.get(id);
    if (!entry) throw new Error('That error isn’t kept any more.');
    await commands.run(
      'app.copyText',
      { text: errorReport(entry) },
      origin.window,
    );
    await commands.run(
      'app.toast',
      { message: 'Copied the error’s details.' },
      origin.window,
    );
  });
  // `errors.clear` and `errors.delete` are writes, undo steps from a window:
  // features/write-commands.ts over `errorsClear` and `errorDelete`.
  commands.handle('errors.markSeen', () => {
    if (repository.markSeen() > 0) errors.changed();
  });

  // The Assistant's turns that failed, once each, as its store reports them.
  const reported = new Set<string>();
  const recordTurns = (turns: Record<string, AssistantTurn>) => {
    for (const turn of Object.values(turns)) {
      if (turn.state !== 'failed' || reported.has(turn.id)) continue;
      reported.add(turn.id);
      errors.record({
        source: 'assistant',
        key: turn.issueKey ?? null,
        command: turn.skillName ?? null,
        message: turn.error ?? 'The Assistant’s answer failed.',
        details: {
          conversationId: turn.conversationId,
          ...(turn.reason ? { reason: turn.reason } : {}),
          extra: {
            origin: turn.origin.kind,
            ...(turn.origin.kind === 'app' ? {} : { rule: turn.origin.ruleId }),
          },
        },
      });
    }
  };
  stores.subscribe((id, value) => {
    if (id === 'assistant.turns')
      recordTurns(value as Record<string, AssistantTurn>);
  });
}
