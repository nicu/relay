import type { MouseEvent } from 'react';
import {
  withAction,
  withActionsInOrder,
  withoutAction,
} from '../../shared/rules/edit';
import { defaultAction } from '../../shared/rules/factory';
import type { Action, ActionKind } from '../../shared/rules/model';
import { assistantReady } from './useCommands';
import { menuAnchor, useContextMenu } from './useContextMenu';
import { useDragReorder } from './useDragReorder';
import type { RuleEdit } from './useRuleConditions';
import { actionEntries } from '../view-models/ruleMenus';

/** A rule's Then: its action menu, edits, and dragging rows to reorder. */
export function useRuleActions({ latest, edit }: RuleEdit) {
  const openMenu = useContextMenu();
  // An action has no id: a row is its index, and a drop only goes above it
  // (the row draws no line below).
  const reorderable = useDragReorder(
    latest().then.map((_, index) => String(index)),
    (ids) => {
      const moved = withActionsInOrder(latest(), ids.map(Number));
      if (moved !== latest()) edit(() => moved);
    },
    { after: false },
  );

  const menu = (
    event: MouseEvent<HTMLElement>,
    pick: (kind: ActionKind) => void,
  ) =>
    void openMenu(
      actionEntries(latest().when.kind, assistantReady(), pick),
      menuAnchor(event.currentTarget),
    );

  const set = (index: number, action: Action, typing?: boolean) =>
    edit((rule) => withAction(rule, index, action), typing);

  return {
    set,
    add: (event: MouseEvent<HTMLElement>) =>
      menu(event, (kind) =>
        edit((rule) => ({
          ...rule,
          then: [...rule.then, defaultAction(kind, rule.when.kind)],
        })),
      ),
    changeKind: (
      index: number,
      action: Action,
      event: MouseEvent<HTMLElement>,
    ) =>
      menu(event, (kind) => {
        if (kind !== action.do) {
          set(index, defaultAction(kind, latest().when.kind));
        }
      }),
    remove: (index: number) => edit((rule) => withoutAction(rule, index)),
    /** What a row takes to be dragged, and to take a drop. */
    dragProps: (index: number) => {
      const row = reorderable.rowProps(String(index));
      return {
        dropBefore: row.drop === 'before',
        onDragStart: row.onDragStart,
        onDragOver: row.onDragOver,
        onDragLeave: row.onDragLeave,
        onDrop: row.onDrop,
        onDragEnd: row.onDragEnd,
      };
    },
  };
}
