import type { DragEvent } from 'react';
import { SettingsLineAdd, QuickActionRow, SettingsLines } from '../primitives';

export interface QuickActionView {
  id: string;
  label: string;
  /** "needs code". */
  note?: string;
  checked: boolean;
}

/**
 * Settings › Assistant › Quick actions: the checklist in its order, each
 * ticked or not and dragged (or moved with ⌥↑ / ⌥↓) to reorder, then "+ Custom prompt…".
 */
export function SettingsQuickActionsPresenter({
  rowId,
  actions,
  dragging,
  drop,
  onToggle,
  onDragStart,
  onDragOver,
  onDragLeave,
  onDrop,
  onDragEnd,
  onMove,
  addLabel,
  onAdd,
}: {
  rowId: string;
  actions: QuickActionView[];
  /** The row being dragged. */
  dragging: string | null;
  /** Where it would land. */
  drop: { id: string; side: 'before' | 'after' } | null;
  onToggle: (id: string, checked: boolean) => void;
  onDragStart: (id: string, event: DragEvent<HTMLDivElement>) => void;
  onDragOver: (id: string, event: DragEvent<HTMLDivElement>) => void;
  onDragLeave: (id: string) => void;
  onDrop: (id: string, event: DragEvent<HTMLDivElement>) => void;
  onDragEnd: () => void;
  onMove: (id: string, by: -1 | 1) => void;
  addLabel: string;
  onAdd: () => void;
}) {
  return (
    <SettingsLines testId="settings-quick-actions" rowId={rowId}>
      {actions.map((action) => (
        <QuickActionRow
          testId={{ id: 'quick-action', 'data-action-id': action.id }}
          key={action.id}
          label={action.label}
          note={action.note}
          checked={action.checked}
          onChange={(checked) => onToggle(action.id, checked)}
          dragging={dragging === action.id}
          drop={drop?.id === action.id ? drop.side : null}
          onDragStart={(event) => onDragStart(action.id, event)}
          onDragOver={(event) => onDragOver(action.id, event)}
          onDragLeave={() => onDragLeave(action.id)}
          onDrop={(event) => onDrop(action.id, event)}
          onDragEnd={onDragEnd}
          onMove={(by) => onMove(action.id, by)}
        />
      ))}
      <SettingsLineAdd testId="settings-quick-actions-add" onClick={onAdd}>
        {addLabel}
      </SettingsLineAdd>
    </SettingsLines>
  );
}
