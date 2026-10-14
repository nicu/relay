import { useRef, useState, type DragEvent } from 'react';
import type { IssueTab } from '../../shared/tabs';
import type { SideRowDrag } from '../primitives';
import type { DropZone, SidebarRow } from '../presenters/SidebarRowPresenter';
import { runCommand } from './useCommands';

/** A dragged tab or group, in the drag's data: its own type, so nothing else drops. */
const DRAG_TYPE = 'application/x-jira-assistant-tab';
/** The top and bottom quarter of a row drop beside it; the middle, into it. */
const EDGE = 0.25;

/** What's being dragged: one tab, or a group with all its tabs. */
type Dragged = { kind: 'tab'; key: string } | { kind: 'group'; id: string };

/**
 * Native drag and drop of tabs and groups between sidebar rows. `dragFor`
 * gives a row's handlers (none in the rail, `disabled`), `hintFor` where a
 * drop would land.
 */
export function useTabDrag({
  tabs,
  disabled,
}: {
  tabs: IssueTab[];
  disabled: boolean;
}) {
  // The tab or group being dragged, and where it would land.
  const dragging = useRef<Dragged | null>(null);
  const [over, setOver] = useState<{ row: string; zone: DropZone } | null>(
    null,
  );

  /**
   * Drops the dragged tab: beside an issue (taking its group, or none), into
   * one (its group, or a new group of the two), into a group, onto Pinned
   * (pins it) or onto Open (out of any group).
   */
  const drop = (target: SidebarRow, zone: DropZone) => {
    const dragged = dragging.current;
    if (!dragged) return;
    if (dragged.kind === 'group') {
      dropGroup(dragged.id, target, zone);
      return;
    }
    const { key } = dragged;
    if (target.kind === 'heading') {
      if (target.id === 'pinned') {
        void runCommand('tabs.move', { key, pinned: true });
      } else if (target.id === 'open') {
        void runCommand('tabs.move', { key, groupId: null });
      }
      return;
    }
    if (target.kind === 'group') {
      void runCommand('tabs.group', { keys: [key], groupId: target.id });
      return;
    }
    if (target.kind !== 'issue' || target.key === key) return;
    const tab = tabs.find((t) => t.key === target.key);
    if (!tab) return;
    if (zone === 'into' && !tab.pinned) {
      void runCommand(
        'tabs.group',
        tab.groupId
          ? { keys: [key], groupId: tab.groupId }
          : { keys: [target.key, key] },
      );
      return;
    }
    // After a tab: before the next one beside it, else at the end of its run.
    const index = tabs.indexOf(tab);
    const next = tabs.slice(index + 1).find((t) => t.key !== key);
    const sameRun =
      next && next.pinned === tab.pinned && next.groupId === tab.groupId;
    void runCommand('tabs.move', {
      key,
      before: zone === 'after' ? (sameRun ? next.key : undefined) : target.key,
      groupId: tab.groupId ?? null,
      pinned: tab.pinned,
    });
  };

  /** The first tab after `key`'s block (its group, or itself) and outside `skip`. */
  const afterBlock = (key: string, skip: string) => {
    const tab = tabs.find((t) => t.key === key);
    if (!tab) return undefined;
    const last = tab.groupId
      ? tabs.findLastIndex((t) => t.groupId === tab.groupId)
      : tabs.indexOf(tab);
    return tabs.slice(last + 1).find((t) => t.groupId !== skip)?.key;
  };

  /**
   * Drops a dragged group, all its tabs together: before or after a tab (or
   * the group that tab is in) or a group, or onto Open (to the end).
   */
  const dropGroup = (id: string, target: SidebarRow, zone: DropZone) => {
    let anchor: string | undefined;
    if (target.kind === 'issue') anchor = target.key;
    else if (target.kind === 'group') {
      anchor = tabs.find((t) => t.groupId === target.id)?.key;
    } else if (target.kind !== 'heading' || target.id !== 'open') return;
    void runCommand('tabs.moveGroup', {
      id,
      before: anchor && zone === 'after' ? afterBlock(anchor, id) : anchor,
    });
  };

  const zoneOf = (
    row: SidebarRow,
    event: DragEvent<HTMLDivElement>,
  ): DropZone | null => {
    const dragged = dragging.current;
    const box = event.currentTarget.getBoundingClientRect();
    const at = (event.clientY - box.top) / box.height;
    if (dragged?.kind === 'group') {
      // A group lands beside a block, never inside one, nor among the pinned.
      if (row.kind === 'heading') return row.id === 'open' ? 'into' : null;
      if (row.kind === 'group') {
        return row.id === dragged.id ? null : at < 0.5 ? 'before' : 'after';
      }
      if (row.kind !== 'issue') return null;
      const tab = tabs.find((t) => t.key === row.key);
      if (!tab || tab.pinned || tab.groupId === dragged.id) return null;
      return at < 0.5 ? 'before' : 'after';
    }
    if (row.kind === 'heading') {
      return row.id === 'epics' ? null : 'into';
    }
    if (row.kind === 'group') return 'into';
    if (row.kind !== 'issue' || row.key === dragged?.key) return null;
    return at < EDGE ? 'before' : at > 1 - EDGE ? 'after' : 'into';
  };

  const dragFor = (
    row: SidebarRow,
    rowKey: string,
  ): SideRowDrag | undefined => {
    if (disabled || row.kind === 'nav' || row.kind === 'epic') return undefined;
    return {
      draggable: row.kind === 'issue' || row.kind === 'group',
      onDragStart: (event) => {
        if (row.kind === 'issue') {
          dragging.current = { kind: 'tab', key: row.key };
        } else if (row.kind === 'group') {
          dragging.current = { kind: 'group', id: row.id };
        } else return;
        event.dataTransfer.effectAllowed = 'move';
        event.dataTransfer.setData(DRAG_TYPE, rowKey);
      },
      onDragOver: (event) => {
        if (!event.dataTransfer.types.includes(DRAG_TYPE)) return;
        const zone = zoneOf(row, event);
        if (!zone) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = 'move';
        if (over?.row !== rowKey || over.zone !== zone) {
          setOver({ row: rowKey, zone });
        }
      },
      onDragLeave: (event) => {
        if (event.currentTarget.contains(event.relatedTarget as Node)) return;
        setOver((current) => (current?.row === rowKey ? null : current));
      },
      onDrop: (event) => {
        event.preventDefault();
        const zone = zoneOf(row, event);
        if (zone) drop(row, zone);
        setOver(null);
        dragging.current = null;
      },
      onDragEnd: () => {
        setOver(null);
        dragging.current = null;
      },
    };
  };
  const hintFor = (rowKey: string) =>
    over?.row === rowKey ? over.zone : undefined;

  return { dragFor, hintFor };
}
