import type { ReactNode } from 'react';
import type { EpicTone } from '../../shared/workflow';
import {
  Button,
  Label,
  Note,
  Text,
  ToneIcon,
  type IconName,
  type IconTone,
} from '../primitives';
import styles from './InboxDetailBodyPresenter.module.css';

export interface DetailAction {
  label: string;
  shortcut?: string;
  disabled?: boolean;
  onClick: () => void;
}

interface InboxDetailBodyPresenterProps {
  title: string;
  epic?: { name: string; tone: EpicTone };
  kind: { label: string; icon: IconName; tone: IconTone };
  /** The rule that put it here ("name — reason"), and a way to edit it. */
  rule?: { text: string; onEdit?: () => void };
  /** An ask: the Jira change a rule wants, and why the app can't make it. */
  ask?: { text: string; note: string };
  /** "What happened", oldest first (a `ThreadListContainer`). */
  events: ReactNode;
  /** More sections after "What happened" (a dry run's why and what). */
  extra?: ReactNode;
  actions: DetailAction[];
  /** The issue itself, after the actions: description and comment thread. */
  details?: ReactNode;
}

/**
 * Title and labels, the rule, what happened (oldest first), the issue's
 * actions, then the issue itself (description and comments).
 */
export function InboxDetailBodyPresenter({
  title,
  epic,
  kind,
  rule,
  ask,
  events,
  extra,
  actions,
  details,
}: InboxDetailBodyPresenterProps) {
  return (
    <>
      <div className={styles.head}>
        <Text variant="subtitle" as="h2">
          {title}
        </Text>
        <span className={styles.labels}>
          {epic && <Label tone={epic.tone}>{epic.name}</Label>}
          <Label
            icon={<ToneIcon name={kind.icon} tone={kind.tone} size="sm" />}
          >
            {kind.label}
          </Label>
        </span>
      </div>
      {rule && (
        <Note
          icon="rule"
          action={rule.onEdit && { label: 'Edit', onClick: rule.onEdit }}
        >
          Rule: {rule.text}
        </Note>
      )}
      {ask && (
        <div className={styles.ask}>
          <Text variant="body">{ask.text}</Text>
          <Note icon="external">{ask.note}</Note>
        </div>
      )}
      {events && (
        <div className={styles.events}>
          <span className={styles.heading}>
            <Text variant="sideHeading">What happened</Text>
          </span>
          {events}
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
      {details}
    </>
  );
}
