// Issue Tools (docs/plugins.md › Built-in plugins): the example of every
// slot but the Timesheet's. It reads issues through `relay.query`, writes a
// label through `relay.mutate` (so it asks for `read-write`, and the user
// confirms each write unless they said not to ask), and reads its own
// settings with `relay.settings.get`.

import { definePlugin, type RelayApi } from '../../shared/plugins/api';
import {
  ageFields,
  boardView,
  dayOf,
  daysText,
  followUpAsks,
  followUpComment,
  followUpErrors,
  isStale,
  markdownList,
  rowBadges,
  withLabel,
  withoutLabel,
  type IssueLike,
} from './tools';

const keysOf = (context: unknown): string[] => {
  const keys = (context as { keys?: unknown } | undefined)?.keys;
  return Array.isArray(keys)
    ? keys.filter((key): key is string => typeof key === 'string')
    : [];
};

/** The keys a command was given: its params' (an action's), else its context's. */
const targetsOf = (context: unknown, params: unknown) => {
  const given = keysOf(params);
  return given.length ? given : keysOf(context);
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
    // A view's row action: { view, row, keys }, or a project's { keys }.
    async followUp({ context, params }, relay) {
      const keys = targetsOf(context, params);
      if (keys.length === 0) throw new Error('Pick an issue to follow up.');
      const label = await followUpLabel(relay);
      const issues = await issuesOf(relay, keys);
      const added: string[] = [];
      for (const [index, fields] of issues.entries()) {
        // Several: how far it's got, in a toast that stays while it runs.
        if (issues.length > 1)
          await relay.progress({
            message: `Adding ${label}…`,
            done: index,
            total: issues.length,
          });
        const labels = withLabel(fields.labels, label);
        if (!labels) continue;
        await relay.mutate('issueSetField', {
          key: fields.issue.key,
          field: 'labels',
          value: labels,
        });
        added.push(fields.issue.key);
      }
      await relay.toast(
        added.length === 0
          ? `Every one already has ${label}`
          : {
              message: `Added ${label} to ${plural(added.length, 'issue')}`,
              action: {
                title: 'Remove',
                command: 'unfollow',
                params: { keys: added },
              },
            },
      );
      return { added: added.length };
    },

    // The toast's Remove: { keys } in params.
    async unfollow({ context, params }, relay) {
      const label = await followUpLabel(relay);
      let removed = 0;
      for (const fields of await issuesOf(relay, targetsOf(context, params))) {
        const labels = withoutLabel(fields.labels, label);
        if (!labels) continue;
        await relay.mutate('issueSetField', {
          key: fields.issue.key,
          field: 'labels',
          value: labels,
        });
        removed += 1;
      }
      await relay.toast(`Removed ${label} from ${plural(removed, 'issue')}`);
      return { removed };
    },

    // A form: asks what's needed, then comments, sets the due date, hands
    // it over and labels it, as answered.
    async followUpWith({ context, params, answers }, relay) {
      const [key] = targetsOf(context, params);
      if (!key) throw new Error('Pick an issue to follow up.');
      const label = await followUpLabel(relay);
      if (!answers) return followUpAsks(key, label);
      const errors = followUpErrors(answers, dayOf(Date.now()));
      if (Object.keys(errors).length) return followUpAsks(key, label, errors);
      await relay.mutate('issueCommentAdd', {
        key,
        body: followUpComment(answers),
      });
      if (typeof answers.due === 'string' && answers.due)
        await relay.mutate('issueSetField', {
          key,
          field: 'duedate',
          value: answers.due,
        });
      if (typeof answers.handTo === 'string' && answers.handTo)
        await relay.mutate('issueAssign', {
          key,
          accountId: answers.handTo,
        });
      if (answers.label === true) {
        const [fields] = await issuesOf(relay, [key]);
        const labels = fields && withLabel(fields.labels, label);
        if (labels)
          await relay.mutate('issueSetField', {
            key,
            field: 'labels',
            value: labels,
          });
      }
      await relay.toast(`Following up on ${key}`);
      return { key };
    },

    // The Follow-ups view: { filter } → sections of rows.
    async board({ context }, relay) {
      const filter =
        (context as { filter?: unknown } | undefined)?.filter === 'involved'
          ? 'involved'
          : 'assigned';
      const listed = await relay.query('issueList', { view: filter });
      const open = listed
        .filter((issue) => issue.status.category !== 'done')
        .slice(0, 100);
      const details = await issuesOf(
        relay,
        open.map((issue) => issue.key),
      );
      return boardView(
        details.map((fields) => ({
          ...like(fields.issue),
          projectKey: fields.issue.projectKey,
          status: fields.issue.status.name,
          labels: fields.labels,
        })),
        {
          label: await followUpLabel(relay),
          now: Date.now(),
          staleDays: await staleDays(relay),
          filter,
        },
      );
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

    // statusBar: no context; a Follow-ups project row: { project } in params.
    async openCount({ params }, relay) {
      const project = (params as { project?: unknown } | null)?.project;
      const issues = (
        await relay.query('issueList', { view: 'assigned' })
      ).filter(
        (issue) =>
          (typeof project !== 'string' || issue.projectKey === project) &&
          issue.status.category !== 'done',
      );
      const days = await staleDays(relay);
      const stale = issues.filter((issue) => isStale(issue, Date.now(), days));
      await relay.toast(
        `${typeof project === 'string' ? `${project}: ` : ''}${plural(issues.length, 'issue')} assigned to you · ${stale.length} stale`,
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
