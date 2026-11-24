import type { Ref } from 'react';
import {
  Button,
  ChangeRow,
  Dot,
  Icon,
  Spinner,
  Popover,
  SyncMark,
  Text,
  ToneIcon,
  type IconName,
  type FloatingAnchor,
} from '../primitives';
import type { Topic } from '../../shared/data/topics';
import type { FetchStepView } from '../view-models/fetchEverything';
import { IssueKeyPresenter } from './IssueKeyPresenter';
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

/** A topic that failed to sync from Jira. */
export interface SyncFailureRowView {
  topic: Topic;
  /** The issue key, or the page: "ONE-12", "Inbox". */
  label: string;
  /** "Couldn’t read this issue". */
  text: string;
  /** How long since it last synced ("3h"); empty if it never did. */
  time: string;
  /** Jira's reason, shown under it. */
  reason: string;
  title: string;
  /** Where it shows: an issue (or epic) to open, or a page. */
  issueKey?: string;
  page?: 'nav.inbox' | 'nav.myWork' | 'nav.timesheet';
}

/**
 * The changes not in Jira yet, over the sync status: what the state
 * means, each change (open it, retry it, discard it), what failed to sync
 * (try it again, dismiss it), and Try now. While Fetch Everything runs it
 * leads with that run's progress, and Stop.
 */
export function OutboxPopoverPresenter({
  anchor,
  icon,
  title,
  meta,
  sentence,
  steps,
  rows,
  failures,
  popoverRef,
  onOpen,
  onCopy,
  onDiscard,
  onKeepMine,
  onOpenFailure,
  onRetryFailure,
  onDismissFailure,
  onDismissAll,
  onTryNow,
  onStop,
}: {
  icon: IconName;
  /** "Offline", "Sending", "Not saved". */
  title: string;
  meta?: string;
  sentence: string;
  /** A long run's phases (Fetch Everything), each with how far it got. */
  steps?: FetchStepView[];
  rows: OutboxRowView[];
  failures: SyncFailureRowView[];
  /** Where it opens: over the sidebar's status, lined up with it. */
  anchor: FloatingAnchor;
  popoverRef?: Ref<HTMLDivElement>;
  onOpen: (issueKey: string) => void;
  /** Copies a refused change's text (a comment) before it's discarded. */
  onCopy: (text: string) => void;
  onDiscard: (id: number) => void;
  /** Conflict: send it over what Jira has now. */
  onKeepMine: (id: number) => void;
  onOpenFailure: (failure: SyncFailureRowView) => void;
  onRetryFailure: (topic: Topic) => void;
  /** Forgets the failure (an issue that's gone) until it's refreshed by hand. */
  onDismissFailure: (topic: Topic) => void;
  /** Every failed read dismissed at once. */
  onDismissAll: () => void;
  onTryNow: () => void;
  /** A long run under way (Fetch Everything): stops it. */
  onStop?: () => void;
}) {
  return (
    <Popover
      testId="outbox-popover"
      anchor={anchor}
      label="Sync with Jira"
      popoverRef={popoverRef}
      flush
      wide
      capped
      header={
        <>
          <div className={styles.head}>
            <Icon name={icon} size="md" />
            <Text testId="outbox-popover-title" variant="heading">
              {title}
            </Text>
            {meta && (
              <span className={styles.meta}>
                <Text testId="outbox-popover-meta" variant="age">
                  {meta}
                </Text>
              </span>
            )}
          </div>
          <p className={styles.sentence}>
            <Text testId="outbox-popover-sentence" variant="detailMuted">
              {sentence}
            </Text>
          </p>
        </>
      }
      footer={
        <>
          <Text testId="outbox-popover-note" variant="age">
            {rows.length
              ? 'Order is kept. Each change is sent in turn.'
              : failures.length
                ? 'Each read again on its own.'
                : 'Stops after the request in flight.'}
          </Text>
          <span className={styles.actions}>
            {failures.length > 1 && (
              <Button
                testId="outbox-popover-dismiss-all"
                size="xs"
                variant="flat"
                onClick={onDismissAll}
              >
                Dismiss all
              </Button>
            )}
            {(rows.length > 0 || failures.length > 0) && (
              <Button
                testId="outbox-popover-try-now"
                size="xs"
                variant="flat"
                onClick={onTryNow}
              >
                Try now
              </Button>
            )}
            {onStop && (
              <Button
                testId="outbox-popover-stop"
                size="xs"
                variant="flat"
                onClick={onStop}
              >
                Stop
              </Button>
            )}
          </span>
        </>
      }
    >
      {steps && (
        <ul className={styles.steps}>
          {steps.map((step) => (
            <li
              data-testid="outbox-step"
              data-state={step.state}
              key={step.label}
              className={styles.step}
            >
              <span className={styles.stepMark}>
                {step.state === 'done' ? (
                  <ToneIcon name="check" tone="ok" size="sm" />
                ) : step.state === 'running' ? (
                  <Spinner label={`${step.label}: ${step.count}`} quiet />
                ) : (
                  <Dot tone="muted" />
                )}
              </span>
              <Text
                testId="outbox-step-label"
                variant={step.state === 'waiting' ? 'detailMuted' : 'detail'}
              >
                {step.label}
              </Text>
              <span className={styles.stepCount}>
                <Text testId="outbox-step-count" variant="age">
                  {step.count}
                </Text>
              </span>
            </li>
          ))}
        </ul>
      )}
      {rows.map((row) => (
        <ChangeRow
          testId={{
            id: 'outbox-change',
            'data-change-id': row.id,
            'data-issue-key': row.issueKey,
          }}
          key={row.id}
          mark={
            <SyncMark
              state={row.failed ? 'failed' : 'pending'}
              title={row.title}
            />
          }
          subject={
            <IssueKeyPresenter
              testId="outbox-change-key"
              issueKey={row.issueKey}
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
      {failures.map((failure) => (
        <ChangeRow
          testId={{ id: 'outbox-failure', 'data-topic': failure.topic }}
          key={failure.topic}
          mark={<SyncMark state="failed" title={failure.title} />}
          subject={
            failure.issueKey ? (
              <IssueKeyPresenter
                testId="outbox-failure-key"
                issueKey={failure.issueKey}
              />
            ) : (
              <Text testId="outbox-failure-key" variant="meta">
                {failure.label}
              </Text>
            )
          }
          issueKey={failure.issueKey}
          text={failure.text}
          time={failure.time}
          title={failure.title}
          detail={failure.reason}
          onOpen={
            failure.issueKey || failure.page
              ? () => onOpenFailure(failure)
              : undefined
          }
          actions={[
            {
              label: 'Try again',
              onClick: () => onRetryFailure(failure.topic),
            },
            {
              label: 'Dismiss',
              onClick: () => onDismissFailure(failure.topic),
            },
          ]}
        />
      ))}
    </Popover>
  );
}
