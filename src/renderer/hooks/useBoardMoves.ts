import { useMemo, useRef, useState } from 'react';
import { planColumnMoveMany } from '../../shared/batch';
import { plural } from '../../shared/format';
import { orderRoutes } from '../../shared/status-routes';
import {
  columnHolding,
  planColumnMove,
  workflowColumns,
  type IssueColumn,
} from '../../shared/workflow';
import { readIssueFields } from '../data/useIssueDetails';
import type { SideRowDrag } from '../primitives';
import { changeMany } from './fieldMenus/batch';
import { moveManyRow, routeRow } from './fieldMenus/statusMenu';
import { menuOrigin } from './menuHost';
import { runCommand } from './useCommands';
import { useContextMenu } from './useContextMenu';
import { movesUnknown, useIssueFieldMenus } from './useIssueFieldMenus';

/** A dragged card, in the drag's data: its own type, so nothing else drops. */
const DRAG_TYPE = 'application/x-relay-card';
/** A status column's group id (`status:in-review`), as `groupIssues` names it. */
const STATUS_GROUP = 'status:';

/** A release's column (`release:#4.2`) on a board grouped by release: its cards. */
export interface ReleaseColumn {
  id: string;
  name: string;
  keys: readonly string[];
}

/**
 * Moving a board's cards between its status columns (`columns`, none when
 * the board isn't grouped by status): by drag and drop (`cardDrag`,
 * `columnDrop`, `dropHint`) and by `moveTo` / `moveBy`, which the board's
 * commands run. A move is a transition through the status menu's path
 * (`issueTransition`, the outbox, undo; its dialog when the move's screen
 * wants fields or a worklog), never a guess: the one status of
 * that column Jira's workflow leads to, a menu of them when several do, a
 * toast saying why when none does or the moves aren't known. While a card
 * is dragged, once its moves are known, the columns it can't go to are
 * dimmed and refuse it (`dropOff`). A card dragged from inside a selection
 * of several takes the whole selection with it (`moveManyTo`).
 *
 * On a board grouped by release (`releases`, the Releases page's), a card
 * moved to another release's column changes its fix version instead: the
 * release added, the board's other releases taken off, one undo step
 * (`issues.editListMany`).
 */
export function useBoardMoves(
  columns: readonly IssueColumn[] | undefined,
  selection: ReadonlySet<string> = new Set(),
  releases?: readonly ReleaseColumn[],
) {
  const releaseOf = (group: string) =>
    releases?.find((release) => release.id === group);
  /** Into release column `group`: added there, off the board's others. */
  const moveToRelease = (keys: readonly string[], group: string) => {
    const target = releaseOf(group);
    if (!target || !releases) return;
    const moving = keys.filter((key) => !target.keys.includes(key));
    if (moving.length === 0) return;
    void changeMany('issues.editListMany', {
      keys: moving,
      field: 'fixVersions',
      add: [target.name],
      remove: releases
        .filter((release) => release.id !== group)
        .map((release) => release.name),
    });
  };
  const { status: statusMenu, move } = useIssueFieldMenus();
  const openMenu = useContextMenu();
  const ordered = useMemo(() => columns && workflowColumns(columns), [columns]);
  // The cards being dragged (one, or the selection it's in) and the column
  // it left; the column it's over.
  const dragging = useRef<{ keys: string[]; from: string } | null>(null);
  const [over, setOver] = useState<string | null>(null);
  // While a card is dragged: the columns Jira's workflow can move it to
  // (its own too), along a route too, once its moves are known; null while they aren't, when
  // every column takes it and the drop says why if it can't.
  const [reachable, setReachable] = useState<ReadonlySet<string> | null>(null);

  /**
   * The columns `key` can move to, from its moves as Jira gives them, and
   * those a route reaches (docs/plans/playbooks.md › Status routes).
   */
  const reachableFrom = async (key: string, from: string) => {
    if (!ordered || releases) return null;
    const [details, choices, routed] = await Promise.all([
      readIssueFields(key),
      runCommand('issues.transitions', { key }),
      runCommand('issues.routes', { key }),
    ]);
    if (!details || choices?.state !== 'ready') return null;
    return new Set([
      from,
      ...[
        ...choices.moves.filter((to) => to.id !== details.issue.status.id),
        ...(routed?.routes ?? []).map((route) => route.to),
      ].map((to) => STATUS_GROUP + columnHolding(to, ordered).id),
    ]);
  };

  const toast = (message: string) => void runCommand('app.toast', { message });

  /** Moves `key` into the column of group `group`; a menu opens `at`. */
  const moveTo = async (
    key: string,
    group: string,
    at?: { x: number; y: number },
  ) => {
    if (releaseOf(group)) return moveToRelease([key], group);
    const target = ordered?.find(
      (column) => STATUS_GROUP + column.id === group,
    );
    if (!ordered || !target) return;
    const [details, choices] = await Promise.all([
      readIssueFields(key),
      runCommand('issues.transitions', { key }),
    ]);
    if (!details || !choices) return;
    const current = details.issue.status;
    if (columnHolding(current, ordered) === target) return;
    if (choices.state !== 'ready') {
      toast(`${key}: ${movesUnknown(choices.state)}`);
      return;
    }
    const plan = planColumnMove(current, choices.moves, target, ordered);
    if (plan.state === 'none') {
      // Several moves away: its route into the column, offered to pick.
      // The column's namesake first (In Progress for In progress), so ↵
      // does the obvious; then the fewest moves.
      const routes = orderRoutes(
        ((await runCommand('issues.routes', { key }))?.routes ?? []).filter(
          (route) => columnHolding(route.to, ordered) === target,
        ),
        target.title,
      );
      if (routes.length > 0) {
        void openMenu(
          [
            { header: `No direct move to ${target.title} · pick a route` },
            ...routes.map((route) => routeRow(key, current, route)),
          ],
          at ?? menuOrigin(),
          { label: `Move ${key} to ${target.title}` },
        );
        return;
      }
      toast(
        `${key} can’t move to ${target.title}: Jira’s workflow has no way there from ${current.name}.`,
      );
    } else if (plan.state === 'one') {
      void move(key, plan.to.id);
    } else if (plan.state === 'several') {
      const menu = await statusMenu(key, (to) =>
        plan.to.some((fit) => fit.id === to.id),
      );
      if (menu)
        void openMenu(menu.entries, at ?? menuOrigin(), {
          ...menu.options,
          label: `Move ${key} to ${target.title}`,
        });
    }
  };

  /**
   * Moves several cards into the column of group `group`: each to a status
   * of it its workflow leads to, along its route when no move does
   * (`planColumnMoveMany`), those in it already staying; a menu opens `at`
   * when the column has several such statuses.
   */
  const moveManyTo = async (
    keys: readonly string[],
    group: string,
    at?: { x: number; y: number },
  ) => {
    if (releaseOf(group)) return moveToRelease(keys, group);
    const target = ordered?.find(
      (column) => STATUS_GROUP + column.id === group,
    );
    if (!ordered || !target) return;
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
    const { moving, choices } = planColumnMoveMany(
      read.flat(),
      target,
      ordered,
    );
    if (moving.length === 0) return;
    const [only] = choices;
    if (!only) {
      toast(
        `${plural(moving.length, 'issue')} can’t move to ${target.title}: Jira’s workflows have no way there.`,
      );
    } else if (choices.length === 1) {
      void changeMany('issues.moveMany', {
        keys: moving,
        to: { id: only.id, name: only.name },
      });
    } else {
      void openMenu(
        choices.map((to) => moveManyRow(moving, to)),
        at ?? menuOrigin(),
        { label: `Move ${plural(moving.length, 'issue')} to ${target.title}` },
      );
    }
  };

  /** Moves `key` a column on (1) or back (-1), from the one it's in. */
  const moveBy = async (key: string, step: 1 | -1) => {
    if (releases) {
      const from = releases.findIndex((release) => release.keys.includes(key));
      const target = from >= 0 ? releases[from + step] : undefined;
      if (target) moveToRelease([key], target.id);
      return;
    }
    if (!ordered) return;
    const details = await readIssueFields(key);
    if (!details) return;
    const from = ordered.indexOf(columnHolding(details.issue.status, ordered));
    const target = ordered[from + step];
    if (target) await moveTo(key, STATUS_GROUP + target.id);
  };

  const isColumn = (group: string) =>
    !!releaseOf(group) ||
    !!ordered?.some((column) => STATUS_GROUP + column.id === group);
  const movable = !!ordered || (releases?.length ?? 0) > 1;

  /**
   * The columns any of `keys` can move to (their own too); null while one's
   * moves aren't known, so every column takes them.
   */
  const reachableFromAll = async (keys: readonly string[], from: string) => {
    if (releases) return null;
    const each = await Promise.all(keys.map((key) => reachableFrom(key, from)));
    if (each.some((columns) => !columns)) return null;
    return new Set(each.flatMap((columns) => [...(columns ?? [])]));
  };

  /** A card's drag handlers, in group `group`; none off a status board. */
  const cardDrag = (key: string, group: string): SideRowDrag | undefined =>
    !movable
      ? undefined
      : {
          draggable: true,
          onDragStart: (event) => {
            // From inside a selection of several, the selection goes with it.
            const keys =
              selection.size > 1 && selection.has(key) ? [...selection] : [key];
            const drag = { keys, from: group };
            dragging.current = drag;
            event.dataTransfer.effectAllowed = 'move';
            event.dataTransfer.setData(DRAG_TYPE, keys.join(' '));
            setReachable(null);
            void (
              keys.length > 1
                ? reachableFromAll(keys, group)
                : reachableFrom(key, group)
            ).then((columns) => {
              // Still this drag.
              if (dragging.current === drag) setReachable(columns);
            });
          },
          onDragEnd: () => {
            dragging.current = null;
            setOver(null);
            setReachable(null);
          },
        };

  /** A column's drop handlers: a status column other than the card's own. */
  const columnDrop = (group: string): SideRowDrag | undefined => {
    if (!isColumn(group)) return undefined;
    // Several may come from different columns: any column takes them.
    const takes = (types: readonly string[]) =>
      types.includes(DRAG_TYPE) &&
      ((dragging.current?.keys.length ?? 0) > 1 ||
        dragging.current?.from !== group) &&
      (!reachable || reachable.has(group));
    return {
      onDragOver: (event) => {
        if (!takes(event.dataTransfer.types)) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = 'move';
        if (over !== group) setOver(group);
      },
      onDragLeave: (event) => {
        if (event.currentTarget.contains(event.relatedTarget as Node)) return;
        setOver((current) => (current === group ? null : current));
      },
      onDrop: (event) => {
        event.preventDefault();
        const dragged = dragging.current;
        dragging.current = null;
        setOver(null);
        setReachable(null);
        const at = { x: event.clientX, y: event.clientY };
        if (dragged && dragged.keys.length > 1)
          void runCommand('issues.moveToColumn', {
            key: dragged.keys[0],
            keys: dragged.keys,
            column: group,
            at,
          });
        else if (dragged && dragged.from !== group)
          void runCommand('issues.moveToColumn', {
            key: dragged.keys[0],
            column: group,
            at,
          });
      },
    };
  };

  return {
    /** Whether the board's columns are statuses or releases, so cards move. */
    enabled: movable,
    moveTo,
    moveManyTo,
    moveBy,
    cardDrag,
    columnDrop,
    dropHint: (group: string) => over === group,
    /** A card is dragged and Jira's workflow has no move to this column. */
    dropOff: (group: string) =>
      !!reachable && isColumn(group) && !reachable.has(group),
  };
}
