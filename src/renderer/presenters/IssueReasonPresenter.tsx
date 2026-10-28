import type { ReactNode } from 'react';
import { Button, Note, Text } from '../primitives';
import styles from './IssueReasonPresenter.module.css';

export interface ReasonAction {
  label: string;
  shortcut?: string;
  disabled?: boolean;
  onClick: () => void;
}

interface IssueReasonPresenterProps {
  /**
   * Why the item is here ("status changed by someone else"), and a way to
   * edit the rule; `lead` for other words than `Here because:` (a timesheet
   * draft's `Drafted because:`, `Carried over from`), `end` for a control at the bar's end.
   * `quotes`: the words that made it so, verbatim (a mail's asking
   * sentence, its deadline, the key it names).
   */
  reason?: {
    text: string;
    lead?: string;
    onEdit?: () => void;
    end?: ReactNode;
    quotes?: string[];
  };
  /** An ask: the Jira change a rule wants, and why the app can't make it. */
  ask?: { text: string; note: string };
  /** More after the ask (an MCP request's details). */
  extra?: ReactNode;
  actions?: ReasonAction[];
}

/**
 * Why a Inbox item (or a timesheet draft) is here, and its own actions
 * (approve, log time; accept a draft) when it has any. Sits above the description; the changes are in Activity.
 */
export function IssueReasonPresenter({
  reason,
  ask,
  extra,
  actions = [],
}: IssueReasonPresenterProps) {
  return (
    <div className={styles.reason}>
      {reason && (
        <Note
          icon="rule"
          action={reason.onEdit && { label: 'Edit', onClick: reason.onEdit }}
          end={reason.end}
        >
          {reason.lead ?? 'Here because:'} {reason.text}
          {reason.quotes?.map((quote) => ` · “${quote}”`).join('')}
        </Note>
      )}
      {ask && (
        <div className={styles.ask}>
          <Text variant="body">{ask.text}</Text>
          <Note icon="external">{ask.note}</Note>
        </div>
      )}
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
    </div>
  );
}
