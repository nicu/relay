import type { Ref } from 'react';
import {
  Button,
  ChangeRow,
  Icon,
  Popover,
  SyncMark,
  Text,
  type IconName,
  type FloatingAnchor,
} from '../primitives';
import styles from './OutboxPopoverPresenter.module.css';

export interface OutboxRowView {
  id: number;
  issueKey: string;
  /** "To Do → In Progress", "Comment: “Empty state done…”". */
  text: string;
  /** "10:44". */
  time: string;
  failed: boolean;
  /** Changed in Jira since it was made here: the user picks a side. */
  conflict?: boolean;
  /** Why Jira refused it, or that it waits. */
  title: string;
  /** Refused: Jira's reason, shown under it. */
  reason?: string;
  /** The words it carries (a comment's): Copy text keeps them. */
  copyText?: string;
}

/**
 * The changes not in Jira yet, under the title bar's status: what the state
 * means, each change (open it, retry it, discard it), and Try now.
 */
export function OutboxPopoverPresenter({
  anchor,
  icon,
  title,
  meta,
  sentence,
  rows,
  popoverRef,
  onOpen,
  onCopy,
  onDiscard,
  onKeepMine,
  onTryNow,
}: {
  icon: IconName;
  /** "Offline", "Sending", "Not saved". */
  title: string;
  meta?: string;
  sentence: string;
  rows: OutboxRowView[];
  /** Under the title bar's status, right-aligned with it. */
  anchor: FloatingAnchor;
  popoverRef?: Ref<HTMLDivElement>;
  onOpen: (issueKey: string) => void;
  /** Copies a refused change's text (a comment) before it's discarded. */
  onCopy: (text: string) => void;
  onDiscard: (id: number) => void;
  /** Conflict: send it over what Jira has now. */
  onKeepMine: (id: number) => void;
  onTryNow: () => void;
}) {
  return (
    <Popover
      anchor={anchor}
      label="Changes not in Jira"
      popoverRef={popoverRef}
      flush
      wide
      footer={
        <>
          <Text variant="age">Order is kept. Each change is sent in turn.</Text>
          <Button size="xs" variant="flat" onClick={onTryNow}>
            Try now
          </Button>
        </>
      }
    >
      <div className={styles.head}>
        <Icon name={icon} size="md" />
        <Text variant="heading">{title}</Text>
        {meta && (
          <span className={styles.meta}>
            <Text variant="age">{meta}</Text>
          </span>
        )}
      </div>
      <p className={styles.sentence}>
        <Text variant="detailMuted">{sentence}</Text>
      </p>
      {rows.map((row) => (
        <ChangeRow
          key={row.id}
          mark={
            <SyncMark
              state={row.failed ? 'failed' : 'pending'}
              title={row.title}
            />
          }
          issueKey={row.issueKey}
          text={row.text}
          time={row.time}
          title={row.title}
          detail={row.conflict ? undefined : row.reason}
          onOpen={() => onOpen(row.issueKey)}
          // Refused: sending it again as it is can't work, so no Retry; the
          // issue opens to change it, its text can be kept, or it goes.
          actions={
            row.conflict
              ? [
                  { label: 'Keep mine', onClick: () => onKeepMine(row.id) },
                  { label: 'Keep theirs', onClick: () => onDiscard(row.id) },
                ]
              : [
                  ...(row.failed && row.copyText
                    ? [
                        {
                          label: 'Copy text',
                          onClick: () => onCopy(row.copyText ?? ''),
                        },
                      ]
                    : []),
                  { label: 'Discard', onClick: () => onDiscard(row.id) },
                ]
          }
        />
      ))}
    </Popover>
  );
}
