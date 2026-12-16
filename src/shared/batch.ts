// A change made to several issues at once (a selection's menu, ⌘K, MCP):
// how each issue takes it, decided the same way in main, the window and any
// other caller, and how it went.

import type { IssueStatus, MoveAsks } from './data/models';
import { movesUnknown } from './field-choices';
import { plural } from './format';
import { orderRoutes, type StatusRoute } from './status-routes';
import {
  columnHolding,
  planColumnMove,
  sameStatusIdOrName,
  type IssueColumn,
} from './workflow';

/** How a change to several issues went, issue by issue. */
export interface BatchOutcome {
  /** Changed here: in Jira, or waiting in the outbox to go there. */
  changed: string[];
  /** Already that way: nothing to change. */
  unchanged: string[];
  /** Not changed, and why: the app couldn't make it, or Jira refused it. */
  refused: { key: string; error: string }[];
}

/** A batch of moves: those whose screen wants more wait for it, unmade. */
export interface BatchMoveOutcome extends BatchOutcome {
  asks: {
    key: string;
    statusId: string;
    to: IssueStatus;
    asks: MoveAsks;
    missing: string[];
  }[];
}

/** One selected issue as a batch move sees it: where it is, where it can go. */
export interface MoveCandidate {
  key: string;
  status: IssueStatus;
  /** Its workflow's moves from there; else why they aren't known. */
  moves: readonly IssueStatus[] | 'waiting' | 'offline' | 'failed';
  /**
   * The statuses only a route reaches from there (`issues.routes`,
   * docs/plans/playbooks.md › Status routes): walked when no move leads
   * there directly.
   */
  routes?: readonly StatusRoute[];
}

/** What a batch move does with one issue. */
export type BatchMoveStep =
  | {
      key: string;
      do: 'move';
      statusId: string;
      /** Several moves away: the statuses passed through, in order. */
      via?: IssueStatus[];
    }
  | { key: string; do: 'already' }
  | { key: string; do: 'cannot'; reason: string };

/**
 * A move of several issues whose workflows may differ: each goes to the
 * status of that name its own workflow leads to (the id where it has it,
 * else the one of the same name, another project's), walks its route there
 * when no move leads there directly, stays where it already is, or can't
 * (no move or route from where it is, or its moves aren't known now); one
 * that can't never holds the others back.
 */
export function planBatchMove(
  issues: readonly MoveCandidate[],
  to: { id?: string; name: string },
): BatchMoveStep[] {
  return issues.map(({ key, status, moves, routes = [] }) => {
    if (sameStatusIdOrName(to, status)) return { key, do: 'already' };
    if (typeof moves === 'string') {
      return { key, do: 'cannot', reason: movesUnknown(moves) };
    }
    const move =
      moves.find((one) => one.id === to.id) ??
      moves.find((one) => sameStatusIdOrName({ name: to.name }, one));
    if (move) return { key, do: 'move', statusId: move.id };
    const route =
      routes.find((one) => one.to.id === to.id) ??
      routes.find((one) => sameStatusIdOrName({ name: to.name }, one.to));
    return route
      ? { key, do: 'move', statusId: route.to.id, via: [...route.via] }
      : {
          key,
          do: 'cannot',
          reason: `Its workflow doesn’t lead from ${status.name} to ${to.name}`,
        };
  });
}

/** A status a selection can move to, and how many of it can. */
export interface BatchMoveChoice extends IssueStatus {
  /** The selected issues that can move there. */
  count: number;
  /** How many of those walk a route there; absent when none does. */
  routed?: number;
}

/**
 * A choice's row, beside its status: `3 of 4` when not all can,
 * `1 along its route` when some walk one; undefined when all go directly.
 */
export function batchChoiceMeta(
  choice: BatchMoveChoice,
  total: number,
): string | undefined {
  const parts = [
    ...(choice.count < total ? [`${choice.count} of ${total}`] : []),
    ...(choice.routed ? [`${choice.routed} along its route`] : []),
  ];
  return parts.length > 0 ? parts.join(' · ') : undefined;
}

/** How a batch step's issues got there, counted: those walking a route. */
const counted = (
  issues: readonly MoveCandidate[],
  to: IssueStatus,
): { count: number; routed?: number } => {
  const steps = planBatchMove(issues, to).filter((step) => step.do === 'move');
  const routed = steps.filter((step) => step.via?.length).length;
  return { count: steps.length, ...(routed > 0 ? { routed } : {}) };
};

/**
 * Where a selection can move: every status at least one of them can move to
 * (by name, so two projects' "In Review" are one choice), in the order its
 * issues list them, then those only a route reaches, fewest moves first;
 * with how many of them can, and how many of those along a route. A status
 * every one is already in is left out.
 */
export function batchMoveChoices(
  issues: readonly MoveCandidate[],
): BatchMoveChoice[] {
  const choices: BatchMoveChoice[] = [];
  const offer = (to: IssueStatus) => {
    if (choices.some((one) => sameStatusIdOrName({ name: to.name }, one)))
      return;
    const { count, routed } = counted(issues, to);
    if (count > 0)
      choices.push({ ...to, count, ...(routed ? { routed } : {}) });
  };
  for (const { moves } of issues) {
    if (typeof moves !== 'string') moves.forEach(offer);
  }
  const routes = orderRoutes(
    issues.flatMap(({ moves, routes = [] }) =>
      typeof moves === 'string' ? [] : routes,
    ),
  );
  for (const route of routes) offer(route.to);
  return choices;
}

/**
 * Several cards dropped on a board's column: those already in it stay; the
 * others move to a status of that column their workflow leads to, or walk
 * their route to one when no move leads there (docs/plans/playbooks.md ›
 * Status routes). `choices`: those statuses, once by name, with how many
 * can go to each and how many of those along a route (one: it's made;
 * several: the user picks; none: nothing can go). A card only a route
 * takes there goes where the others go; when every card needs a route, its
 * statuses are the choices, the column's namesake first, then the fewest
 * moves. `moving`: the keys the pick is made for, those that can't saying
 * why when `issues.moveMany` runs them.
 */
export function planColumnMoveMany(
  issues: readonly MoveCandidate[],
  target: IssueColumn,
  columns: readonly IssueColumn[],
): { moving: string[]; choices: BatchMoveChoice[] } {
  const moving: string[] = [];
  const offered: IssueStatus[] = [];
  const offer = (to: IssueStatus) => {
    if (!offered.some((one) => sameStatusIdOrName({ name: to.name }, one)))
      offered.push(to);
  };
  const routed: StatusRoute[] = [];
  for (const { key, status, moves, routes = [] } of issues) {
    const plan =
      typeof moves === 'string'
        ? null
        : planColumnMove(status, moves, target, columns);
    if (plan?.state === 'here') continue;
    moving.push(key);
    if (plan?.state === 'one') offer(plan.to);
    else if (plan?.state === 'several') plan.to.forEach(offer);
    else if (plan?.state === 'none')
      routed.push(
        ...routes.filter(
          (route) => columnHolding(route.to, columns) === target,
        ),
      );
  }
  // Only a route goes there for every card: its statuses are the choices.
  if (offered.length === 0)
    orderRoutes(routed, target.title).forEach((route) => offer(route.to));
  const picking = issues.filter(({ key }) => moving.includes(key));
  const choices = offered.flatMap((to): BatchMoveChoice[] => {
    const { count, routed: along } = counted(picking, to);
    return count > 0
      ? [{ ...to, count, ...(along ? { routed: along } : {}) }]
      : [];
  });
  return { moving, choices };
}

/** A list field (labels, fix versions) with some values added and some taken off. */
export function editedList(
  current: readonly string[],
  {
    add = [],
    remove = [],
  }: { add?: readonly string[]; remove?: readonly string[] },
): string[] {
  const kept = current.filter((value) => !remove.includes(value));
  return [
    ...new Set([...kept, ...add.filter((value) => !remove.includes(value))]),
  ];
}

/** Each value the selection's lists hold, and how many of them hold it. */
export function listTally(
  lists: readonly (readonly string[])[],
): { value: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const list of lists) {
    for (const value of new Set(list)) {
      counts.set(value, (counts.get(value) ?? 0) + 1);
    }
  }
  return [...counts].map(([value, count]) => ({ value, count }));
}

/**
 * What a window says once a batch is done, beyond the undo step's toast:
 * the issues refused and why, the moves waiting for their screen. Null when
 * every issue took it.
 */
export function batchNotice(
  outcome: BatchOutcome & { asks?: BatchMoveOutcome['asks'] },
): string | null {
  const parts: string[] = [];
  const { refused, asks = [] } = outcome;
  if (refused.length > 0) {
    const reasons = refused.map(
      ({ key, error }) => `${key} (${error.replace(/\.$/, '')})`,
    );
    parts.push(
      `Couldn’t change ${plural(refused.length, 'issue')}: ${reasons.join('; ')}.`,
    );
  }
  if (asks.length > 0) {
    const keys = asks.map((one) => one.key).join(', ');
    parts.push(`${keys} ${asks.length === 1 ? 'needs' : 'need'} more to move.`);
  }
  return parts.length > 0 ? parts.join(' ') : null;
}

/**
 * ` (ONE-2 along its route)`, after a batch move's done line: the moved
 * keys (`sent`) that walk a route there (`along`); empty when none does.
 */
export function batchAlongNote(
  sent: readonly string[],
  along: readonly string[],
): string {
  const walked = sent.filter((key) => along.includes(key));
  if (walked.length === 0) return '';
  const who =
    walked.length > 2 ? plural(walked.length, 'issue') : walked.join(' and ');
  return ` (${who} along ${walked.length === 1 ? 'its route' : 'their routes'})`;
}

/** How several issues are named in an undo step: `ONE-1` alone, else `3 issues`. */
export const batchName = (keys: readonly string[]) =>
  keys.length === 1 ? keys[0] : plural(keys.length, 'issue');
