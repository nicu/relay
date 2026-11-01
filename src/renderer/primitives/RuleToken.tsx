import type { ReactNode } from 'react';
import { Icon, type IconName } from './Icon';
import { testAttrs, type TestId } from './testId';
import styles from './RuleToken.module.css';

export type RuleTokenKind =
  | 'word'
  | 'value'
  | 'status'
  | 'needs'
  | 'hide'
  | 'notify'
  | 'agent'
  | 'jira'
  | 'flow';

const ICONS: Partial<Record<RuleTokenKind, IconName>> = {
  notify: 'bell',
  agent: 'sparkle',
  jira: 'status-change',
};

/** A rule as a sentence: muted words around token chips; `dim` when off. */
export function RuleSentence({
  testId,
  dim,
  children,
}: {
  testId?: TestId;
  dim?: boolean;
  children: ReactNode;
}) {
  return (
    <span
      {...testAttrs(testId, 'rule-sentence')}
      className={dim ? `${styles.sentence} ${styles.dim}` : styles.sentence}
    >
      {children}
    </span>
  );
}

/**
 * One piece of a rule sentence. Words are plain muted text; values and
 * statuses are chips; Inbox is the accent chip, Hide a faint outline;
 * notify, agent and Jira actions are neutral chips with a coloured icon.
 */
export function RuleToken({
  testId,
  kind,
  children,
}: {
  testId?: TestId;
  kind: RuleTokenKind;
  children: ReactNode;
}) {
  if (kind === 'word')
    return (
      <span {...testAttrs(testId)} className={styles.word}>
        {children}
      </span>
    );
  const icon = ICONS[kind];
  return (
    <span {...testAttrs(testId)} className={`${styles.tok} ${styles[kind]}`}>
      {icon && (
        <span className={styles.icon}>
          <Icon name={icon} size="xs" />
        </span>
      )}
      {children}
    </span>
  );
}
