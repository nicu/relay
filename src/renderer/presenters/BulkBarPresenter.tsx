import type { ReactNode, Ref } from 'react';
import {
  FloatingBar,
  FloatingBarButton,
  FloatingBarDivider,
  FloatingBarLabel,
} from '../primitives';
import styles from './BulkBarPresenter.module.css';

interface BulkBarPresenterProps {
  count: number;
  /** Any ticked row is unread: the toggle reads "Mark read". */
  anyUnread: boolean;
  onToggleRead: () => void;
  onSnooze: () => void;
  /** The snooze menu, opened upwards from the Snooze button. */
  snoozeMenu?: ReactNode;
  /** Wraps the Snooze button and its menu (clicks inside don't dismiss it). */
  snoozeRef?: Ref<HTMLSpanElement>;
  onDone: () => void;
  onDismiss: () => void;
  onClear: () => void;
}

/** `3 selected | Mark read U · Snooze H · Done E · Not mine | ✕ Esc`. */
export function BulkBarPresenter({
  count,
  anyUnread,
  onToggleRead,
  onSnooze,
  snoozeMenu,
  snoozeRef,
  onDone,
  onDismiss,
  onClear,
}: BulkBarPresenterProps) {
  return (
    <FloatingBar label="Selected items">
      <FloatingBarLabel>{count} selected</FloatingBarLabel>
      <FloatingBarDivider />
      <FloatingBarButton
        label={anyUnread ? 'Mark read' : 'Mark unread'}
        icon={anyUnread ? 'dot-hollow' : 'dot-filled'}
        shortcut="U"
        onClick={onToggleRead}
      />
      <span ref={snoozeRef} className={styles.anchor}>
        <FloatingBarButton
          label="Snooze"
          icon="snooze"
          shortcut="H"
          pressed={!!snoozeMenu}
          onClick={onSnooze}
        />
        {snoozeMenu && <span className={styles.menu}>{snoozeMenu}</span>}
      </span>
      <FloatingBarButton
        label="Done"
        icon="check-circle"
        shortcut="E"
        onClick={onDone}
      />
      <FloatingBarButton
        label="Not mine"
        icon="circle-slash"
        onClick={onDismiss}
      />
      <FloatingBarDivider />
      <FloatingBarButton label="✕" shortcut="Esc" onClick={onClear} />
    </FloatingBar>
  );
}
