// Issue Tools (docs/plugins.md › Built-in plugins): the example of every
// slot but the Timesheet's. It reads issues through `relay.query`, writes a
// label through `relay.mutate` (so it asks for `read-write`, and the user
// confirms each write unless they said not to ask), and reads its own
// settings with `relay.settings.get`.

import { definePlugin, type RelayApi } from '../../shared/plugins/api';
import {
  ageFields,
  daysText,
  isStale,
  markdownList,
  rowBadges,
  withLabel,
  type IssueLike,
} from './tools';

const keysOf = (context: unknown): string[] => {
  const keys = (context as { keys?: unknown } | undefined)?.keys;
  return Array.isArray(keys)
    ? keys.filter((key): key is string => typeof key === 'string')
    : [];
};

const plural = (count: number, word: string) =>
  `${count} ${word}${count === 1 ? '' : 's'}`;

async function staleDays(relay: RelayApi) {
  return Number(await relay.settings.get('staleDays')) || 14;
}

async function followUpLabel(relay: RelayApi) {
  return String((await relay.settings.get('label')) || 'follow-up');
}

/** The issues of these keys the app holds, in the order given. */
async function issuesOf(relay: RelayApi, keys: readonly string[]) {
  const found = await Promise.all(
    keys.map((key) => relay.query('issueFields', { key })),
  );
  return found.flatMap((fields) => (fields ? [fields] : []));
}

const like = (issue: IssueLike): IssueLike => ({
  key: issue.key,
  summary: issue.summary,
  createdAt: issue.createdAt,
  updatedAt: issue.updatedAt,
});

export default definePlugin({
  commands: {
    // issue.menu, selection.menu: { keys }; from ⌘K, the selection's.
    async followUp({ context, params }, relay) {
      const keys = keysOf(context ?? params);
      if (keys.length === 0) throw new Error('Pick an issue to follow up.');
      const label = await followUpLabel(relay);
      let added = 0;
      for (const fields of await issuesOf(relay, keys)) {
        const labels = withLabel(fields.labels, label);
        if (!labels) continue;
        await relay.mutate('issueSetField', {
          key: fields.issue.key,
          field: 'labels',
          value: labels,
        });
        added += 1;
      }
      await relay.toast(
        added === 0
          ? `Every one already has ${label}`
          : `Added ${label} to ${plural(added, 'issue')}`,
      );
      return { added };
    },

    // issue.rail: { key } → fields.
    async age({ context, params }, relay) {
      const key = (context ?? params) as { key?: unknown } | undefined;
      if (typeof key?.key !== 'string') throw new Error('Which issue?');
      const fields = await relay.query('issueFields', { key: key.key });
      if (!fields) return { fields: [], rows: [], empty: 'Not stored here.' };
      const token = await relay.settings.get('token');
      return {
        fields: [
          ...ageFields(like(fields.issue), Date.now()),
          ...(token ? [{ label: 'Secret', value: 'Stored' }] : []),
        ],
        rows: [],
      };
    },

    // list.rowBadge: { keys } of the rows shown → badges by key.
    async badges({ context }, relay) {
      if ((await relay.settings.get('badges')) === false) return {};
      const issues = await issuesOf(relay, keysOf(context));
      return rowBadges(
        issues.map((fields) => ({
          ...like(fields.issue),
          labels: fields.labels,
        })),
        {
          label: await followUpLabel(relay),
          now: Date.now(),
          staleDays: await staleDays(relay),
        },
      );
    },

    // statusBar: no context.
    async openCount(_input, relay) {
      const issues = await relay.query('issueList', { view: 'assigned' });
      const days = await staleDays(relay);
      const stale = issues.filter((issue) => isStale(issue, Date.now(), days));
      await relay.toast(
        `${plural(issues.length, 'issue')} assigned to you · ${stale.length} stale`,
      );
      return { open: issues.length, stale: stale.length };
    },

    // today.section: { date } → rows.
    async today(_input, relay) {
      const days = await staleDays(relay);
      const now = Date.now();
      const issues = await relay.query('issueList', { view: 'assigned' });
      return {
        fields: [],
        rows: issues
          .filter((issue) => isStale(issue, now, days))
          .slice(0, 10)
          .map((issue) => ({
            title: issue.summary,
            detail: `${issue.key} · unchanged for ${daysText(Math.floor((now - issue.updatedAt) / 86_400_000))}`,
            issueKey: issue.key,
            tone: 'warn',
          })),
        empty: 'Nothing assigned to you has gone stale.',
      };
    },

    // copy.transform: { keys } → the text copied.
    async copyMarkdown({ context, params }, relay) {
      const issues = await issuesOf(relay, keysOf(context ?? params));
      return markdownList(issues.map((fields) => like(fields.issue)));
    },
  },
});
