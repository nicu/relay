// What asks for the user's decision is shown the moment it arrives
// (docs/plans/notifications.md › Asks), never left to be found: a change
// set, an MCP client's, the Assistant's or a plugin's write, a rule's Jira
// action. Its review opens in the main window; while Relay isn't in front,
// a notification says so and the dock bounces (the taskbar flashes) until
// it is. Followed by the tables they live in, whoever made them.

import type { CommandCall } from '../../shared/commands';
import { errorMessage } from '../../shared/errors';
import type { Notice, WindowFocus } from '../../shared/notices';
import { newAsks, reviewAsks, type ReviewAsk } from '../../shared/review-asks';
import type { AppContext } from '../core/context';
import { runQuery, type Queries } from '../data/queries';
import { onWritten } from '../db/tables';

export function registerReviewAsks(
  context: AppContext,
  deps: {
    queries: Queries;
    /** Whether a Relay window is in front, the main one behind others, or none showing. */
    window: () => WindowFocus;
  },
) {
  const { commands, windows, db } = context;

  const read = async () =>
    reviewAsks({
      changeSets: (await runQuery(deps.queries, 'changeSets', {})).data,
      requests: (await runQuery(deps.queries, 'mcpRequests', {})).data,
      asks: (await runQuery(deps.queries, 'ruleAsks', {})).data,
    });

  const show = (ask: ReviewAsk) => {
    const open: CommandCall = { id: 'changes.review', params: { id: ask.id } };
    const main = windows.get('main');
    // Its dialog, where the user decides: ready in the main window.
    if (main && !main.isDestroyed())
      void commands.run('changes.review', { id: ask.id }, main);
    // Not in front (or no main window to show it): told, and the eye drawn.
    if (main && deps.window() === 'focused') return;
    const notice: Notice = {
      key: `review:${ask.id}`,
      title: ask.title,
      ...(ask.body ? { body: ask.body } : {}),
      ...(ask.issueKey ? { issueKey: ask.issueKey } : {}),
      open,
      actions: [{ label: 'Review', call: open }],
      when: main ? 'unfocused' : 'always',
      attention: 'until-focused',
    };
    void commands.run('notify.post', notice, null);
  };

  // What waited at startup was shown then (or is in the sidebar's count):
  // only what arrives after.
  let known: Set<string> | null = null;
  let looking: Promise<void> = Promise.resolve();
  const look = () => {
    looking = looking
      .then(async () => {
        const now = await read();
        const fresh = known ? newAsks(known, now) : [];
        known = new Set(now.map((ask) => ask.id));
        // The newest: the dialog shows one; the rest wait in its queue.
        const newest = fresh.at(-1);
        if (newest) show(newest);
      })
      .catch((error: unknown) => {
        context.errors.record({
          source: 'notification',
          message: `Couldn’t show what asks for review: ${errorMessage(error)}`,
        });
      });
  };
  context.scope.add(
    onWritten(db, ['change_sets', 'mcp_requests', 'rule_asks'], look),
  );
  look();
}
