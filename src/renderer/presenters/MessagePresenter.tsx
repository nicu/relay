import type { ReactNode } from 'react';
import { Button, Text, testAttrs, testPart, type TestId } from '../primitives';
import styles from './MessagePresenter.module.css';

interface MessagePresenterProps {
  /** Its parts' ids follow (`message-title`); a page's own says which it is. */
  testId?: TestId;
  title: string;
  detail?: string;
  tone?: 'quiet' | 'error';
  /** A mark over the title (Inbox's). */
  icon?: ReactNode;
  /** What the page shows with the note, between it and `action`. */
  children?: ReactNode;
  /** One thing to do about it, under the note. */
  action?: {
    label: string;
    shortcut?: string;
    onClick: () => void;
    testId?: TestId;
  };
}

/** A centred note for empty, loading and failed states. */
export function MessagePresenter({
  testId = 'message',
  title,
  detail,
  tone = 'quiet',
  icon,
  children,
  action,
}: MessagePresenterProps) {
  return (
    <div
      {...testAttrs(testId)}
      className={styles.message}
      role={tone === 'error' ? 'alert' : 'status'}
    >
      {icon}
      <Text testId={testPart(testId, 'title')} variant="heading">
        {title}
      </Text>
      {detail && (
        <Text
          testId={testPart(testId, 'detail')}
          variant={tone === 'error' ? 'error' : 'detailMuted'}
        >
          {detail}
        </Text>
      )}
      {children}
      {action && (
        <Button
          testId={action.testId ?? testPart(testId, 'action')}
          shortcut={action.shortcut}
          onClick={action.onClick}
        >
          {action.label}
        </Button>
      )}
    </div>
  );
}
