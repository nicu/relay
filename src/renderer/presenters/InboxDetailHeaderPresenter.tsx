import type { ReactNode, Ref } from 'react';
import type { StatusKind } from '../../shared/workflow';
import {
  Divider,
  HeaderBar,
  IssueLink,
  StatusIcon,
  Text,
  ToolButton,
  type IssueLinkActions,
} from '../primitives';
import styles from './InboxDetailHeaderPresenter.module.css';

/** The item's actions; shortcuts are labels for the tooltips. */
export interface InboxDetailHeaderActions {
  /** The item is unread now, so the button offers "Mark read". */
  unread: boolean;
  onToggleRead: () => void;
  onSnooze: () => void;
  onDone: () => void;
  onDismiss: () => void;
  onOpenInJira?: () => void;
  shortcuts: {
    toggleRead?: string;
    snooze?: string;
    done?: string;
    dismiss?: string;
    openInJira?: string;
  };
}

interface InboxDetailHeaderPresenterProps {
  issueKey: string;
  status?: { kind: StatusKind; name: string };
  keyLink?: IssueLinkActions & { href: string };
  actions: InboxDetailHeaderActions;
  /** The open snooze menu, dropped under the Snooze button, right-aligned. */
  snoozeMenu?: ReactNode;
  /** Wraps the Snooze button and its menu (clicks inside don't dismiss it). */
  snoozeRef?: Ref<HTMLSpanElement>;
}

/** `● ONE-2318 Changes requested ……… ○ ◷ ✓ ⊘ | ↗` atop the detail panel. */
export function InboxDetailHeaderPresenter({
  issueKey,
  status,
  keyLink,
  actions,
  snoozeMenu,
  snoozeRef,
}: InboxDetailHeaderPresenterProps) {
  const { shortcuts } = actions;
  return (
    <HeaderBar dense>
      {status && <StatusIcon kind={status.kind} />}
      <Text variant="issueKey">
        {keyLink ? <IssueLink issueKey={issueKey} {...keyLink} /> : issueKey}
      </Text>
      {status && (
        <span className={styles.status}>
          <Text variant="meta">{status.name}</Text>
        </span>
      )}
      <span className={styles.actions}>
        <ToolButton
          size="header"
          icon={actions.unread ? 'dot-hollow' : 'dot-filled'}
          label={actions.unread ? 'Mark read' : 'Mark unread'}
          shortcut={shortcuts.toggleRead}
          onClick={actions.onToggleRead}
        />
        <span ref={snoozeRef} className={styles.anchor}>
          <ToolButton
            size="header"
            icon="snooze"
            label="Snooze"
            shortcut={shortcuts.snooze}
            popup
            expanded={!!snoozeMenu}
            onClick={actions.onSnooze}
          />
          {snoozeMenu && <span className={styles.menu}>{snoozeMenu}</span>}
        </span>
        <ToolButton
          size="header"
          icon="check-circle"
          label="Done"
          shortcut={shortcuts.done}
          onClick={actions.onDone}
        />
        <ToolButton
          size="header"
          icon="circle-slash"
          label="Not mine"
          shortcut={shortcuts.dismiss}
          onClick={actions.onDismiss}
        />
        {actions.onOpenInJira && (
          <>
            <Divider vertical />
            <ToolButton
              icon="external"
              label="Open in Jira"
              shortcut={shortcuts.openInJira}
              onClick={actions.onOpenInJira}
            />
          </>
        )}
      </span>
    </HeaderBar>
  );
}
