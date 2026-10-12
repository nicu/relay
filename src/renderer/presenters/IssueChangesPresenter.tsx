import type { ReactNode } from 'react';
import { Button, Note, Text } from '../primitives';
import styles from './IssueChangesPresenter.module.css';

export interface ChangesAction {
  label: string;
  shortcut?: string;
  disabled?: boolean;
  onClick: () => void;
}

interface IssueChangesPresenterProps {
  /** Why the item is here ("status changed by someone else"), and a way to edit the rule. */
  reason?: { text: string; onEdit?: () => void };
  /** An ask: the Jira change a rule wants, and why the app can't make it. */
  ask?: { text: string; note: string };
  /** What happened, oldest first, already drawn (dividers and folds included). */
  events?: ReactNode;
  /** More after the events (an MCP request's details). */
  extra?: ReactNode;
  actions?: ChangesAction[];
}

/**
 * Needs me's Changes tab: why the item is here, what happened since, and the
 * item's own actions (approve, log time) when it has any.
 */
export function IssueChangesPresenter({
  reason,
  ask,
  events,
  extra,
  actions = [],
}: IssueChangesPresenterProps) {
  return (
    <>
      {reason && (
        <Note
          icon="rule"
          action={reason.onEdit && { label: 'Edit', onClick: reason.onEdit }}
        >
          Here because: {reason.text}
        </Note>
      )}
      {ask && (
        <div className={styles.ask}>
          <Text variant="body">{ask.text}</Text>
          <Note icon="external">{ask.note}</Note>
        </div>
      )}
      {events && <div className={styles.events}>{events}</div>}
      {extra}
      {actions.length > 0 && (
        <div className={styles.actions}>
          {actions.map((action, index) => (
            <Button
              key={action.label}
              variant={index === 0 ? 'primary' : 'default'}
              shortcut={action.shortcut}
              disabled={action.disabled}
              onClick={action.onClick}
            >
              {action.label}
            </Button>
          ))}
        </div>
      )}
    </>
  );
}
