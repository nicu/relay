import { useRef, useState, type DragEvent } from 'react';
import type { IssueTab } from '../../shared/tabs';
import type { SideRowDrag } from '../primitives';
import type { DropZone, SidebarRow } from '../presenters/SidebarRowPresenter';
import { runCommand } from './useCommands';

/** A dragged tab, in the drag's data: its own type, so nothing else drops. */
const DRAG_TYPE = 'application/x-jira-assistant-tab';
/** The top and bottom quarter of a row drop beside it; the middle, into it. */
const EDGE = 0.25;

/**
 * Native drag and drop of tabs between sidebar rows. `dragFor` gives a row's
 * handlers (none in the rail, `disabled`), `hintFor` where a drop would land.
 */
export function useTabDrag({
  tabs,
  disabled,
}: {
  tabs: IssueTab[];
  disabled: boolean;
}) {
  // The tab being dragged, and where it would land.
  const dragging = useRef<string | null>(null);
  const [over, setOver] = useState<{ row: string; zone: DropZone } | null>(
    null,
  );

  /**
   * Drops the dragged tab: beside an issue (taking its group, or none), into
   * one (its group, or a new group of the two), into a group, onto Pinned
   * (pins it) or onto Open (out of any group).
   */
  const drop = (target: SidebarRow, zone: DropZone) => {
    const key = dragging.current;
    if (!key) return;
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

  const zoneOf = (
    row: SidebarRow,
    event: DragEvent<HTMLDivElement>,
  ): DropZone | null => {
    if (row.kind === 'heading') {
      return row.id === 'epics' ? null : 'into';
    }
    if (row.kind === 'group') return 'into';
    if (row.kind !== 'issue' || row.key === dragging.current) return null;
    const box = event.currentTarget.getBoundingClientRect();
    const at = (event.clientY - box.top) / box.height;
    return at < EDGE ? 'before' : at > 1 - EDGE ? 'after' : 'into';
  };

  const dragFor = (
    row: SidebarRow,
    rowKey: string,
  ): SideRowDrag | undefined => {
    if (disabled || row.kind === 'nav' || row.kind === 'epic') return undefined;
    return {
      draggable: row.kind === 'issue',
      onDragStart: (event) => {
        if (row.kind !== 'issue') return;
        dragging.current = row.key;
        event.dataTransfer.effectAllowed = 'move';
        event.dataTransfer.setData(DRAG_TYPE, row.key);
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
