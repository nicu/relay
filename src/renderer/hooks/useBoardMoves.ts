import { useMemo, useRef, useState } from 'react';
import type { IssueStatus } from '../../shared/data/models';
import {
  columnOf,
  workflowColumns,
  type IssueColumn,
} from '../../shared/workflow';
import { readIssueDetails } from '../data/useIssueDetails';
import { useMutation } from '../data/useMutation';
import type { SideRowDrag } from '../primitives';
import { menuOrigin } from './menuHost';
import { runCommand } from './useCommands';
import { useContextMenu } from './useContextMenu';
import { movesUnknown, useIssueFieldMenus } from './useIssueFieldMenus';

/** A dragged card, in the drag's data: its own type, so nothing else drops. */
const DRAG_TYPE = 'application/x-relay-card';
/** A status column's group id (`status:in-review`), as `groupIssues` names it. */
const STATUS_GROUP = 'status:';

/**
 * Moving a board's cards between its status columns (`columns`, none when
 * the board isn't grouped by status): by drag and drop (`cardDrag`,
 * `columnDrop`, `dropHint`) and by `moveTo` / `moveBy`, which the board's
 * commands run. A move is a transition through the status menu's path
 * (`issueTransition`, the outbox, undo), never a guess: the one status of
 * that column Jira's workflow leads to, a menu of them when several do, a
 * toast saying why when none does or the moves aren't known. While a card
 * is dragged, once its moves are known, the columns it can't go to are
 * dimmed and refuse it (`dropOff`).
 */
export function useBoardMoves(columns: readonly IssueColumn[] | undefined) {
  const transition = useMutation('issueTransition');
  const { status: statusMenu } = useIssueFieldMenus();
  const openMenu = useContextMenu();
  const ordered = useMemo(() => columns && workflowColumns(columns), [columns]);
  // The card being dragged and the column it left; the column it's over.
  const dragging = useRef<{ key: string; from: string } | null>(null);
  const [over, setOver] = useState<string | null>(null);
  // While a card is dragged: the columns Jira's workflow can move it to
  // (its own too), once its moves are known; null while they aren't, when
  // every column takes it and the drop says why if it can't.
  const [reachable, setReachable] = useState<ReadonlySet<string> | null>(null);

  /** The columns `key` can move to, from its moves as Jira gives them. */
  const reachableFrom = async (key: string, from: string) => {
    if (!ordered) return null;
    const [details, choices] = await Promise.all([
      readIssueDetails(key),
      runCommand('issues.transitions', { key }),
    ]);
    if (!details || choices?.state !== 'ready') return null;
    const columnFor = (status: IssueStatus) =>
      columnOf(status, ordered) ?? ordered[0];
    return new Set([
      from,
      ...choices.moves
        .filter((to) => to.id !== details.issue.status.id)
        .map((to) => STATUS_GROUP + columnFor(to).id),
    ]);
  };

  const toast = (message: string) => void runCommand('app.toast', { message });

  /** Moves `key` into the column of group `group`; a menu opens `at`. */
  const moveTo = async (
    key: string,
    group: string,
    at?: { x: number; y: number },
  ) => {
    const target = ordered?.find(
      (column) => STATUS_GROUP + column.id === group,
    );
    if (!ordered || !target) return;
    // Where the board puts a status (one no column takes: the first).
    const columnFor = (status: IssueStatus) =>
      columnOf(status, ordered) ?? ordered[0];
    const [details, choices] = await Promise.all([
      readIssueDetails(key),
      runCommand('issues.transitions', { key }),
    ]);
    if (!details || !choices) return;
    const current = details.issue.status;
    if (columnFor(current) === target) return;
    if (choices.state !== 'ready') {
      toast(`${key}: ${movesUnknown(choices.state)}`);
      return;
    }
    const fits = choices.moves.filter(
      (to) => to.id !== current.id && columnFor(to) === target,
    );
    if (fits.length === 0) {
      toast(
        `${key} can’t move to ${target.title}: Jira’s workflow has no way there from ${current.name}`,
      );
    } else if (fits.length === 1) {
      void transition.run({ key, statusId: fits[0].id });
    } else {
      const menu = await statusMenu(key, (to) =>
        fits.some((fit) => fit.id === to.id),
      );
      if (menu)
        void openMenu(menu.entries, at ?? menuOrigin(), {
          ...menu.options,
          label: `Move ${key} to ${target.title}`,
        });
    }
  };

  /** Moves `key` a column on (1) or back (-1), from the one it's in. */
  const moveBy = async (key: string, step: 1 | -1) => {
    if (!ordered) return;
    const details = await readIssueDetails(key);
    if (!details) return;
    const from = ordered.indexOf(
      columnOf(details.issue.status, ordered) ?? ordered[0],
    );
    const target = ordered[from + step];
    if (target) await moveTo(key, STATUS_GROUP + target.id);
  };

  const isColumn = (group: string) =>
    !!ordered?.some((column) => STATUS_GROUP + column.id === group);

  /** A card's drag handlers, in group `group`; none off a status board. */
  const cardDrag = (key: string, group: string): SideRowDrag | undefined =>
    ordered && {
      draggable: true,
      onDragStart: (event) => {
        dragging.current = { key, from: group };
        event.dataTransfer.effectAllowed = 'move';
        event.dataTransfer.setData(DRAG_TYPE, key);
        setReachable(null);
        void reachableFrom(key, group).then((columns) => {
          // Still this drag.
          if (dragging.current?.key === key) setReachable(columns);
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
    const takes = (types: readonly string[]) =>
      types.includes(DRAG_TYPE) &&
      dragging.current?.from !== group &&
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
        if (dragged && dragged.from !== group)
          void runCommand('issue.moveToColumn', {
            key: dragged.key,
            column: group,
            at: { x: event.clientX, y: event.clientY },
          });
      },
    };
  };

  return {
    /** Whether the board's columns are statuses, so cards move. */
    enabled: !!ordered,
    moveTo,
    moveBy,
    cardDrag,
    columnDrop,
    dropHint: (group: string) => over === group,
    /** A card is dragged and Jira's workflow has no move to this column. */
    dropOff: (group: string) =>
      !!reachable && isColumn(group) && !reachable.has(group),
  };
}
