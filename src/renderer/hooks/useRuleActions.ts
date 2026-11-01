import { useState, type DragEvent, type MouseEvent } from 'react';
import {
  withAction,
  withActionMoved,
  withoutAction,
} from '../../shared/rules/edit';
import { defaultAction } from '../../shared/rules/factory';
import type { Action, ActionKind } from '../../shared/rules/model';
import { assistantReady } from './useCommands';
import { menuAnchor, useContextMenu } from './useContextMenu';
import type { RuleEdit } from './useRuleConditions';
import { actionEntries } from '../view/ruleMenus';

/** A rule's Then: its action menu, edits, and dragging rows to reorder. */
export function useRuleActions({ latest, edit }: RuleEdit) {
  const openMenu = useContextMenu();
  const [dragged, setDragged] = useState<number | null>(null);
  const [dropAt, setDropAt] = useState<number | null>(null);
  const endDrag = () => {
    setDragged(null);
    setDropAt(null);
  };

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
    dragProps: (index: number) => ({
      dropBefore: dropAt === index && dragged !== null,
      onDragStart: (event: DragEvent<HTMLDivElement>) => {
        event.dataTransfer.effectAllowed = 'move';
        event.dataTransfer.setData('text/plain', String(index));
        setDragged(index);
      },
      onDragOver: (event: DragEvent<HTMLDivElement>) => {
        if (dragged === null) return;
        event.preventDefault();
        if (dropAt !== index) setDropAt(index);
      },
      onDrop: (event: DragEvent<HTMLDivElement>) => {
        event.preventDefault();
        if (dragged !== null && dragged !== index) {
          edit((rule) => withActionMoved(rule, dragged, index));
        }
        endDrag();
      },
      onDragEnd: endDrag,
    }),
  };
}
