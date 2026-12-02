// Status walk: a plugin Relay doesn't ship (docs/plans/status-walk-plugin.md).
// To use it: Settings › Plugins › Open folder, copy this folder in, Refresh,
// then turn it on in Settings › Access (Read & write).
//
// STEPS are your workflow's statuses, in order. On an issue in one of them,
// the button beside its status (or ⌘K, or MCP) moves it to the next, waits
// for Jira, and goes on until the last. A move that asks for time opens
// Relay's Move dialog; once it's made, the walk goes on.
// Keep plugin.json's `when.statuses` as STEPS without the last.

const STEPS = ['To Do', 'Ready', 'In Construction'];
const TARGET = STEPS[STEPS.length - 1];

const same = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();

module.exports = {
  commands: {
    async walk({ context, params }, relay) {
      const key = (context && context.key) || (params && params.key);
      if (typeof key !== 'string')
        throw new Error(`Move to ${TARGET} needs an issue key.`);

      // Where it is now (after a Move dialog, too: never the button's).
      const fields = await relay.query('issueFields', { key });
      if (!fields) throw new Error(`${key} isn’t in Relay.`);
      let status = fields.issue.status.name;

      // At most one move per step: never round in circles.
      for (let moves = 0; moves < STEPS.length; moves++) {
        const at = STEPS.findIndex((step) => same(step, status));
        if (at === -1)
          throw new Error(
            `${key} is in ${status}, which isn’t on the way to ${TARGET}.`,
          );
        if (at === STEPS.length - 1) {
          await relay.toast(`${key} is in ${TARGET}.`);
          return { key, status };
        }

        const next = STEPS[at + 1];
        const read = await relay.run('issues.transitions', { key });
        if (!read || read.state !== 'ready')
          throw new Error(`Couldn’t read where ${key} can move now.`);
        const to = read.moves.find((move) => same(move.name, next));
        if (!to)
          throw new Error(`Jira offers no move from ${status} to ${next}.`);

        const moved = await relay.run('issues.moveNow', {
          key,
          statusId: to.id,
        });
        // Ask before changes is on: it waits in Relay's review.
        if (moved.status === 'pending') {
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
        status = (moved.status && moved.status.name) || next;
      }
      throw new Error(`${key} didn’t reach ${TARGET}.`);
    },
  },
};
