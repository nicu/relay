import type { Ref } from 'react';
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
  /** The snooze menu is showing: the button reads as pressed. */
  snoozeOpen?: boolean;
  /** Wraps the Snooze button; the menu opens from it. */
  snoozeRef?: Ref<HTMLSpanElement>;
  onDone: () => void;
  onDismiss: () => void;
  onClear: () => void;
  /** Each action's key, from the keymap (`U`, `Z`, `D`, `N`). */
  shortcuts: {
    toggleRead?: string;
    snooze?: string;
    done?: string;
    dismiss?: string;
  };
}

/** `3 selected | Mark read U · Snooze Z · Done D · Not mine N | ✕ Esc`. */
export function BulkBarPresenter({
  count,
  anyUnread,
  onToggleRead,
  onSnooze,
  snoozeOpen,
  snoozeRef,
  onDone,
  onDismiss,
  onClear,
  shortcuts,
}: BulkBarPresenterProps) {
  return (
    <FloatingBar label="Selected items">
      <FloatingBarLabel>{count} selected</FloatingBarLabel>
      <FloatingBarDivider />
      <FloatingBarButton
        label={anyUnread ? 'Mark read' : 'Mark unread'}
        icon={anyUnread ? 'dot-hollow' : 'dot-filled'}
        shortcut={shortcuts.toggleRead}
        onClick={onToggleRead}
      />
      <span ref={snoozeRef} className={styles.anchor}>
        <FloatingBarButton
          label="Snooze"
          icon="snooze"
          shortcut={shortcuts.snooze}
          pressed={!!snoozeOpen}
          onClick={onSnooze}
        />
      </span>
      <FloatingBarButton
        label="Done"
        icon="check-circle"
        shortcut={shortcuts.done}
        onClick={onDone}
      />
      <FloatingBarButton
        label="Not mine"
        icon="circle-slash"
        shortcut={shortcuts.dismiss}
        onClick={onDismiss}
      />
      <FloatingBarDivider />
      <FloatingBarButton label="✕" shortcut="Esc" onClick={onClear} />
    </FloatingBar>
  );
}
