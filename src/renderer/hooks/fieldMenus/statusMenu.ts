import {
  batchChoiceMeta,
  batchMoveChoices,
  type BatchMoveChoice,
} from '../../../shared/batch';
import type { IssueStatus } from '../../../shared/data/models';
import { movesUnknown, statusGroups } from '../../../shared/field-choices';
import { plural } from '../../../shared/format';
import {
  orderRoutes,
  routePath,
  routeSummary,
  type StatusRoute,
} from '../../../shared/status-routes';
import { statusKind } from '../../../shared/workflow';
import { readIssueFields } from '../../data/useIssueDetails';
import { runCommand } from '../useCommands';
import type { MenuEntry } from '../useContextMenu';
import { changeMany } from './batch';
import { note, nothing, type FieldMenu } from './fieldMenu';
import { statusLead } from '../../view-models/menuLeads';

/**
 * A move; what's left for a window is showing how it went: why it can't, or
 * the dialog for what its screen wants (required fields, a worklog).
 */
export async function moveIssue(key: string, statusId: string) {
  const outcome = await runCommand('issues.move', { key, statusId });
  if (outcome?.state === 'gone') {
    void runCommand('app.toast', {
      message: `Couldn’t move ${key}: Jira’s workflow no longer leads there from where it is.`,
    });
  } else if (outcome?.state === 'asks') {
    void runCommand('issues.moveWithFields', {
      key,
      statusId,
      prepared: { to: outcome.to, asks: outcome.asks },
    });
  }
}

/**
 * A status several moves away (docs/plans/playbooks.md › Status routes):
 * walked along its route; a window shows how it went, as for one move.
 */
export async function moveIssueAlong(key: string, statusId: string) {
  const outcome = await runCommand('issues.move', { key, statusId });
  if (outcome?.state === 'gone') {
    void runCommand('app.toast', {
      message: `Couldn’t move ${key}: Jira’s workflow no longer leads there from where it is.`,
    });
  } else if (outcome?.state === 'asks') {
    void runCommand('issues.moveWithFields', {
      key,
      statusId,
      prepared: { to: outcome.to, asks: outcome.asks },
    });
  }
}

/**
 * A status reached by a route from `from`, as a menu row: the status whole,
 * beside it how many moves and the first stop (`3 moves · via Approved`),
 * the whole walk in its tooltip.
 */
export const routeRow = (
  key: string,
  from: IssueStatus,
  route: StatusRoute,
): MenuEntry => ({
  label: route.to.name,
  meta: routeSummary(route),
  metaTitle: routePath(from, route),
  metaYields: true,
  lead: statusLead(statusKind(route.to)),
  run: () => void moveIssueAlong(key, route.to.id),
});

/**
 * Where it can move: Jira's transitions for it (read now when not known or
 * stale), the status it's in checked in its group, then the statuses a
 * route reaches. Never guessed: while a
 * status change waits for Jira, or when Jira can't be asked, the menu says
 * so instead. `only`: just those moves (a board drop's, into one column).
 */
export async function statusMenu(
  key: string,
  only?: (to: IssueStatus) => boolean,
): Promise<FieldMenu | null> {
  const [details, choices, routed] = await Promise.all([
    readIssueFields(key),
    runCommand('issues.transitions', { key }),
    runCommand('issues.routes', { key }),
  ]);
  if (!details || !choices) return null;
  const current = details.issue.status;
  // Further: statuses only a route reaches, after the moves Jira lists.
  const routes = orderRoutes(
    (routed?.routes ?? []).filter((route) => !only || only(route.to)),
  );
  const row = (to: IssueStatus): MenuEntry => {
    const now = to.id === current.id;
    return {
      label: to.name,
      lead: statusLead(statusKind(to)),
      checked: now,
      run: now ? nothing : () => void moveIssue(key, to.id),
    };
  };
  return {
    entries:
      choices.state === 'ready'
        ? [
            ...statusGroups(choices.moves, only).flatMap((group) => [
              { header: group.title },
              ...group.moves.map(row),
            ]),
            ...(routes.length > 0
              ? [
                  { header: 'Further, along its route' },
                  ...routes.map((route) => routeRow(key, current, route)),
                ]
              : []),
          ]
        : [
            row(current),
            { separator: true },
            note(movesUnknown(choices.state)),
          ],
    options: {
      label: `Move ${key} to`,
      // Once the waiting change lands (or is refused): the real moves.
      reload:
        choices.state === 'ready'
          ? undefined
          : async () => (await statusMenu(key, only))?.entries ?? null,
    },
  };
}

/**
 * A status several issues can move to, as a menu row: how many of them can,
 * when not all, and how many walk a route there (`batchChoiceMeta`); the
 * pick moves every one that can (`issues.moveMany`).
 */
export function moveManyRow(
  keys: readonly string[],
  to: BatchMoveChoice,
): MenuEntry {
  return {
    label: to.name,
    lead: statusLead(statusKind(to)),
    meta: batchChoiceMeta(to, keys.length),
    run: () =>
      void changeMany('issues.moveMany', {
        keys: [...keys],
        to: { id: to.id, name: to.name },
      }),
  };
}

/**
 * Where a selection can move: each status any of them can reach by its own
 * workflow (`batchMoveChoices`), grouped as one issue's are, then those
 * only a route reaches under **Further, along their routes**; with how many
 * can when not all, and how many walk a route; a pick moves every one that
 * can (`issues.moveMany`).
 */
export async function statusMenuMany(
  keys: readonly string[],
): Promise<FieldMenu | null> {
  const read = await Promise.all(
    keys.map(async (key) => {
      const [details, choices, routed] = await Promise.all([
        readIssueFields(key),
        runCommand('issues.transitions', { key }),
        runCommand('issues.routes', { key }),
      ]);
      if (!details || !choices) return [];
      const moves = choices.state === 'ready' ? choices.moves : choices.state;
      const routes = routed?.routes ?? [];
      return [{ key, status: details.issue.status, moves, routes }];
    }),
  );
  const candidates = read.flat();
  if (candidates.length === 0) return null;
  const choices = batchMoveChoices(candidates);
  const unknown = candidates.find(
    (one): one is typeof one & { moves: 'waiting' | 'offline' | 'failed' } =>
      typeof one.moves === 'string',
  );
  const row = (to: BatchMoveChoice) => moveManyRow(keys, to);
  // Further: statuses every one that can reaches only along its route.
  const further = choices.filter((one) => one.routed === one.count);
  const direct = choices.filter((one) => !further.includes(one));
  return {
    entries: [
      ...statusGroups(direct).flatMap((group) => [
        { header: group.title },
        ...group.moves.map((to) =>
          row(direct.find((one) => one.id === to.id) ?? { ...to, count: 0 }),
        ),
      ]),
      ...(further.length > 0
        ? [{ header: 'Further, along their routes' }, ...further.map(row)]
        : []),
      ...(unknown
        ? [
            ...(choices.length > 0 ? [{ separator: true } as const] : []),
            note(`${unknown.key}: ${movesUnknown(unknown.moves)}`),
          ]
        : []),
    ],
    options: { label: `Move ${plural(keys.length, 'issue')} to` },
  };
}
