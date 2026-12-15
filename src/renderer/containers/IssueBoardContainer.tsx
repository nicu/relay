import { useMemo, useRef, type KeyboardEvent } from 'react';
import {
  BOARD_KEYS,
  bindingCall,
  isModPress,
  viewCommandForKeyPress,
} from '../../shared/keymap';
import type { IssueColumn } from '../../shared/workflow';
import { useBoardMoves } from '../hooks/useBoardMoves';
import { runCommand, useCommandHandler } from '../hooks/useCommands';
import type { ListNavigation } from '../hooks/useListNavigation';
import { usePlatform } from '../hooks/usePlatform';
import { useIssueLinks } from '../hooks/useIssueLinks';
import { useTokenPx } from '../hooks/useTokenPx';
import { BoardLayout } from '../layouts/BoardLayout';
import { GroupHeaderPresenter } from '../presenters/GroupHeaderPresenter';
import { GroupMarkerPresenter } from '../presenters/GroupMarkerPresenter';
import { IssueCardPresenter } from '../presenters/IssueCardPresenter';
import type { IssueViewGroup, IssueViewItem } from '../view-models/issueRow';
import {
  VirtualListContainer,
  type VirtualListHandle,
} from './VirtualListContainer';

interface IssueBoardContainerProps {
  groups: IssueViewGroup[];
  selection: ReadonlySet<string>;
  onSelectionChange: (next: ReadonlySet<string>) => void;
  onActivate: (keys: string[]) => void;
  /** Right-click, the Menu key or ⇧F10 on a card. */
  onIssueMenu?: (key: string, at: { x: number; y: number } | undefined) => void;
  /**
   * The view's keys (`useIssueListKeys`), before the board's own, with the
   * issue under the cursor; true when handled.
   */
  onKeyDown?: (event: KeyboardEvent, focused: string | undefined) => boolean;
  /**
   * The status columns its groups are (`status:<id>`), when grouped by
   * status: then cards move between them (drag, ⇧← ⇧→), changing status.
   */
  columns?: readonly IssueColumn[];
}

/**
 * Issues as a board: one virtual column per group, sharing one selection.
 * ← → move between columns, landing on the card at the same height. With
 * status `columns`, a card dragged to another column, or moved with ⇧← ⇧→,
 * changes status (`useBoardMoves`); dragged from inside a selection, the
 * selection moves with it.
 */
export function IssueBoardContainer({
  groups,
  selection,
  onSelectionChange,
  onActivate,
  onIssueMenu,
  onKeyDown: onViewKeyDown,
  columns,
}: IssueBoardContainerProps) {
  const { platform, keymap } = usePlatform();
  // Grouped by release (the Releases page's): a card moves between them.
  const releases = useMemo(
    () =>
      groups
        .filter(
          (group) =>
            group.id.startsWith('release:') && group.id !== 'release:none',
        )
        .map((group) => ({
          id: group.id,
          name: group.title,
          keys: group.issues.map((issue) => issue.issueKey),
        })),
    [groups],
  );
  const moves = useBoardMoves(
    columns,
    selection,
    releases.length > 0 ? releases : undefined,
  );
  useCommandHandler(
    'issues.moveToColumn',
    ({ key, keys, column, step, at }) =>
      void (column === undefined
        ? step && moves.moveBy(key, step)
        : keys && keys.length > 1
          ? moves.moveManyTo(keys, column, at)
          : moves.moveTo(key, column, at)),
    moves.enabled,
  );
  const handles = useRef<(VirtualListHandle | null)[]>([]);
  const linkFor = useIssueLinks();
  const cardGuess = useTokenPx('--list-row-h') * 2.5;
  const gap = useTokenPx('--board-card-gap');
  const paddingStart = useTokenPx('--sp-4');
  const paddingEnd = useTokenPx('--sp-12');

  const onKeyDown =
    (column: number) => (event: KeyboardEvent, navigation: ListNavigation) => {
      const focused = groups[column]?.issues[navigation.focusedIndex];
      if (onViewKeyDown?.(event, focused?.issueKey)) return true;
      const move =
        moves.enabled &&
        viewCommandForKeyPress(event, platform, BOARD_KEYS, keymap);
      if (move) {
        event.preventDefault();
        // ⇧→ ⇧←: the column step, on the card under the cursor.
        const { params } = bindingCall(move);
        if (focused)
          void runCommand('issues.moveToColumn', {
            ...(params as { step: 1 | -1 }),
            key: focused.issueKey,
          });
        return true;
      }
      const mod = isModPress(event, platform);
      if (mod && !event.shiftKey && !event.altKey && event.key === 'a') {
        event.preventDefault();
        onSelectionChange(
          new Set(
            groups.flatMap((group) => group.issues.map((i) => i.issueKey)),
          ),
        );
        return true;
      }
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return false;
      event.preventDefault();
      const step = event.key === 'ArrowLeft' ? -1 : 1;
      let target = column + step;
      while (
        target >= 0 &&
        target < groups.length &&
        groups[target].issues.length === 0
      )
        target += step;
      const from = handles.current[column];
      const to = handles.current[target];
      if (!to || !from) return true;
      const offset =
        navigation.focusedIndex >= 0
          ? from.viewportOffsetOf(navigation.focusedIndex)
          : 0;
      const index = Math.min(
        to.indexAtViewportOffset(Math.max(0, offset)),
        groups[target].issues.length - 1,
      );
      to.focus();
      to.moveTo(
        Math.max(0, index),
        mod && platform !== 'macos' ? 'move' : 'select',
      );
      return true;
    };

  return (
    <BoardLayout
      columns={groups.map((group, column) => ({
        id: group.id,
        drop: moves.columnDrop(group.id),
        dropHint: moves.dropHint(group.id),
        dropOff: moves.dropOff(group.id),
        header: (
          <GroupHeaderPresenter
            variant="column"
            title={group.title}
            count={group.issues.length}
            detail={group.detail}
            open={group.open}
            lead={<GroupMarkerPresenter marker={group.marker} />}
          />
        ),
        body: (
          <VirtualListContainer<IssueViewItem>
            handleRef={(handle) => {
              handles.current[column] = handle;
            }}
            items={group.issues}
            getKey={(issue) => issue.issueKey}
            estimateSize={() => cardGuess}
            measure
            gap={gap}
            paddingStart={paddingStart}
            paddingEnd={paddingEnd}
            inset="cards"
            getLabel={(issue) => issue.title}
            selection={selection}
            onSelectionChange={onSelectionChange}
            onActivate={onActivate}
            onItemContextMenu={
              onIssueMenu && ((issue, at) => onIssueMenu(issue.issueKey, at))
            }
            label={group.title}
            onKeyDown={onKeyDown(column)}
            renderItem={(issue, state) => (
              <IssueCardPresenter
                {...issue}
                selected={state.selected}
                focused={state.focused}
                keyLink={linkFor(issue.issueKey)}
                epicPreview={issue.epic && linkFor(issue.epic.key).onPreview}
                drag={moves.cardDrag(issue.issueKey, group.id)}
              />
            )}
          />
        ),
      }))}
    />
  );
}
