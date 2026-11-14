// Evidence on an issue's code (docs/plans/product-knowledge.md › 10): the
// commands that act on it, each with explicit targets so a click, ⌘K, MCP
// or a plugin runs the same, and the possible regressions rules read.
// - `evidence.linkRegression`: the bug linked to what it may regress ("is
//   caused by", else Relates), through `issue.linkMention`: the outbox and
//   undo.
// - `evidence.dismissRegression`: Not related, kept locally (undoable).
// - `evidence.copyRetestList`: the closed work its commits may affect.
// The evidence itself is read in product knowledge's utility process
// (`knowledgeIssueEvidence`, `knowledgeRegressions`).

import { RULE_SCOPE } from '../../shared/data/queries';
import { topics, type Topic } from '../../shared/data/topics';
import { regressionLink, retestList } from '../../shared/knowledge/evidence';
import type { AppContext } from '../core/context';
import type { IssueData } from '../data/issue-data';
import type { Write } from '../data/mutations';
import { runQuery, type Queries } from '../data/queries';
import type { InboxFeature } from './inbox';

const sameRegressions = (
  a: ReadonlyMap<string, readonly string[]>,
  b: ReadonlyMap<string, readonly string[]>,
) =>
  a.size === b.size &&
  [...a].every(([key, causes]) => b.get(key)?.join() === causes.join());

export function registerEvidence(
  context: AppContext,
  deps: {
    write: Write;
    queries: Queries;
    data: Pick<IssueData, 'issues' | 'sync'>;
    inbox: Pick<InboxFeature, 'regressions' | 'rulesService'>;
    changed: (topics: Topic[]) => void;
  },
) {
  const { commands } = context;
  const { write, queries, data, inbox } = deps;

  commands.handle('evidence.linkRegression', async ({ key, cause }, origin) => {
    const types =
      runQuery(queries, 'issueFields', { key }).data?.linkTypes ?? [];
    const link = regressionLink(types);
    await commands.run(
      'issue.linkMention',
      { key, otherKey: cause, type: link.type, side: link.side },
      origin.window,
    );
    return { type: link.type, label: link.label };
  });

  commands.handle('evidence.dismissRegression', ({ key, cause }, origin) =>
    write(
      'regressionDismiss',
      { key, otherKey: cause },
      { record: !!origin.window },
    ),
  );

  commands.handle('evidence.copyRetestList', async ({ key }, origin) => {
    const { data: evidence } = await queries.knowledgeIssueEvidence({ key });
    const work = evidence?.closedWork;
    if (!work?.issues.length)
      throw new Error(
        `No closed issue changed the files ${key}'s commits change.`,
      );
    await commands.run(
      'app.copyText',
      { text: retestList(work) },
      origin.window,
    );
    return { count: work.issues.length };
  });

  // Rules' Possible regression: the involved bugs' regressions, read again
  // with each index run (and Not related), and state rules checked again
  // when they moved.
  let reading: Promise<void> | null = null;
  let again = false;
  const read = async () => {
    const keys = data.issues.listKeys(RULE_SCOPE);
    const { data: found } = await queries.knowledgeRegressions({ keys });
    const next = new Map(Object.entries(found));
    if (context.scope.closed || sameRegressions(next, inbox.regressions.get()))
      return;
    inbox.regressions.set(next);
    if (!context.stores.get('app.preferences').rulesRunAfterSync) return;
    inbox.rulesService.recheckState();
    deps.changed([topics.inbox()]);
  };
  const refresh = () => {
    if (reading) {
      again = true;
      return;
    }
    reading = read()
      .catch((error: unknown) => {
        context.errors.record({
          source: 'sync',
          command: 'possible regressions',
          message: `Couldn’t read possible regressions for rules: ${error instanceof Error ? error.message : String(error)}`,
        });
      })
      .finally(() => {
        reading = null;
        if (again) {
          again = false;
          refresh();
        }
      });
  };
  context.scope.add(
    data.sync.onChanged((changed) => {
      if (changed.includes(topics.knowledge())) refresh();
    }),
  );
  refresh();
}
