// Status walk (docs/plugins.md › Built-in plugins,
// docs/plans/status-walk-plugin.md): ships with Relay, off until turned on
// in Settings › Plugins (Read & write).
//
// START are the statuses a walk may begin in, never moved to; STEPS the ones
// on the way to the last, in order, across the workflows it walks (ONE's
// Generic and Bug workflows here). On an issue in one of them, the button
// beside its status (or ⌘K, or MCP) moves it to the furthest step ahead that
// Jira offers from where it is, waits for Jira, and goes on until the last:
// a Bug in Approved for Development goes straight to Construction; a Generic
// issue walks the design steps first. A move that asks for time opens
// Relay's Move dialog; once it's made, the walk goes on.
// Keep plugin.json's `when.statuses` as START and STEPS without the last.

import { definePlugin, type PluginAsked } from '../../src/shared/plugins/api';

const START = ['Open', 'Backlog'];
const STEPS = [
  'Business Requirements',
  'Approved for Development',
  'Engineering Requirements',
  'Detailed Design',
  'Design Review',
  'Construction',
];
const TARGET = STEPS[STEPS.length - 1];

const same = (a: string, b: string) =>
  a.trim().toLowerCase() === b.trim().toLowerCase();

/** Ask before changes held the call: turned down, or waiting in the review. */
const asked = (answer: unknown): answer is PluginAsked =>
  typeof answer === 'object' &&
  answer !== null &&
  'requestId' in answer &&
  'status' in answer;

export default definePlugin({
  commands: {
    async walk({ context, params }, relay) {
      const key =
        (context as { key?: unknown } | undefined)?.key ??
        (params as { key?: unknown } | null)?.key;
      if (typeof key !== 'string')
        throw new Error(`Move to ${TARGET} needs an issue key.`);

      // Where it is now (after a Move dialog, too: never the button's).
      const fields = await relay.query('issueFields', { key });
      if (!fields) throw new Error(`${key} isn’t in Relay.`);
      let status = fields.issue.status.name;

      // At most one move per step: never round in circles.
      for (let moves = 0; moves < STEPS.length; moves++) {
        // From a start, every step is ahead; never back to a start.
        const starting = START.some((start) => same(start, status));
        const at = starting
          ? -1
          : STEPS.findIndex((step) => same(step, status));
        if (at === -1 && !starting)
          throw new Error(
            `${key} is in ${status}, which isn’t on the way to ${TARGET}.`,
          );
        if (at === STEPS.length - 1) {
          await relay.toast(`${key} is in ${TARGET}.`);
          return { key, status };
        }

        const read = await relay.run('issues.transitions', { key });
        if (asked(read) || read.state !== 'ready')
          throw new Error(`Couldn’t read where ${key} can move now.`);
        // The furthest step ahead Jira offers from here: workflows that skip
        // steps go straight on.
        let to: { id: string; name: string } | undefined;
        let next = '';
        for (const step of STEPS.slice(at + 1)) {
          const move = read.moves.find((one) => same(one.name, step));
          if (move) {
            to = move;
            next = step;
          }
        }
        if (!to)
          throw new Error(
            `Jira offers no move from ${status} toward ${TARGET}.`,
          );

        const moved = await relay.run('issues.moveNow', {
          key,
          statusId: to.id,
        });
        // Ask before changes is on: run from a click, Relay asked there and
        // then and this goes on once approved; turned down, it stops here.
        // Run otherwise (MCP, automation), the move waits in the review.
        if (asked(moved)) {
          if (moved.status === 'denied') return { key, status, denied: true };
          await relay.toast(moved.message);
          return { key, status, pending: true };
        }
        // Its screen wants time or a field: Relay's Move dialog asks, then
        // runs this again.
        if (moved.state === 'asks')
          return { moveAsks: { key, statusId: to.id } };
        if (moved.state === 'refused') throw new Error(moved.error);
        if (moved.state === 'gone')
          throw new Error(`Jira no longer moves ${key} to ${next}.`);
        if (moved.state === 'queued') {
          await relay.toast(
            `${key} moves to ${next} once Jira answers: run it again then.`,
          );
          return { key, status, queued: true };
        }
        status = moved.status?.name || next;
      }
      throw new Error(`${key} didn’t reach ${TARGET}.`);
    },
  },
});
