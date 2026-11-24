// A change made to several issues at once (a selection's menu, ⌘K, MCP):
// how each issue takes it, decided the same way in main, the window and any
// other caller, and how it went.

import type { IssueStatus, MoveAsks } from './data/models';
import { movesUnknown } from './field-choices';
import { plural } from './format';
import { planColumnMove, type IssueColumn } from './workflow';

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
}

/** What a batch move does with one issue. */
export type BatchMoveStep =
  | { key: string; do: 'move'; statusId: string }
  | { key: string; do: 'already' }
  | { key: string; do: 'cannot'; reason: string };

const sameStatus = (a: { id?: string; name: string }, b: IssueStatus) =>
  a.id === b.id || a.name.toLowerCase() === b.name.toLowerCase();

/**
 * A move of several issues whose workflows may differ: each goes to the
 * status of that name its own workflow leads to (the id where it has it,
 * else the one of the same name, another project's), stays where it already
 * is, or can't (no such move from where it is, or its moves aren't known
 * now); one that can't never holds the others back.
 */
export function planBatchMove(
  issues: readonly MoveCandidate[],
  to: { id?: string; name: string },
): BatchMoveStep[] {
  return issues.map(({ key, status, moves }) => {
    if (sameStatus(to, status)) return { key, do: 'already' };
    if (typeof moves === 'string') {
      return { key, do: 'cannot', reason: movesUnknown(moves) };
    }
    const move =
      moves.find((one) => one.id === to.id) ??
      moves.find((one) => sameStatus({ name: to.name }, one));
    return move
      ? { key, do: 'move', statusId: move.id }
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
}

/**
 * Where a selection can move: every status at least one of them can move to
 * (by name, so two projects' "In Review" are one choice), in the order its
 * issues list them, with how many of them can. A status every one is
 * already in is left out.
 */
export function batchMoveChoices(
  issues: readonly MoveCandidate[],
): BatchMoveChoice[] {
  const choices: BatchMoveChoice[] = [];
  for (const { moves } of issues) {
    if (typeof moves === 'string') continue;
    for (const move of moves) {
      if (choices.some((one) => sameStatus({ name: move.name }, one))) continue;
      const count = planBatchMove(issues, move).filter(
        (step) => step.do === 'move',
      ).length;
      if (count > 0) choices.push({ ...move, count });
    }
  }
  return choices;
}

/**
 * Several cards dropped on a board's column: those already in it stay; the
 * others move to a status of that column their workflow leads to. `choices`:
 * those statuses, once by name, with how many can go to each (one: it's
 * made; several: the user picks; none: nothing can go). `moving`: the keys
 * the pick is made for, those that can't saying why when `issues.moveMany`
 * runs them.
 */
export function planColumnMoveMany(
  issues: readonly MoveCandidate[],
  target: IssueColumn,
  columns: readonly IssueColumn[],
): { moving: string[]; choices: BatchMoveChoice[] } {
  const moving: string[] = [];
  const choices: BatchMoveChoice[] = [];
  for (const { key, status, moves } of issues) {
    const plan =
      typeof moves === 'string'
        ? null
        : planColumnMove(status, moves, target, columns);
    if (plan?.state === 'here') continue;
    moving.push(key);
    if (plan?.state !== 'one' && plan?.state !== 'several') continue;
    const fits = plan.state === 'one' ? [plan.to] : plan.to;
    for (const to of fits) {
      const same = choices.find((one) => sameStatus({ name: to.name }, one));
      if (same) same.count += 1;
      else choices.push({ ...to, count: 1 });
    }
  }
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

/** How several issues are named in an undo step: `ONE-1` alone, else `3 issues`. */
export const batchName = (keys: readonly string[]) =>
  keys.length === 1 ? keys[0] : plural(keys.length, 'issue');
