import type { ReactNode, Ref } from 'react';
import {
  Dot,
  Icon,
  StatusButton,
  ToolButton,
  type DotTone,
  type IconName,
  type StatusShape,
} from '../primitives';
import styles from './SyncStatusPresenter.module.css';

/** What the status shows: a dot (Synced) or an icon (Syncing, Offline, Not saved). */
export interface SyncStatusView {
  lead: { dot: DotTone } | { icon: IconName; spin?: boolean };
  label: string;
  /** Changes waiting, or refused. */
  count?: number;
  /** In a sentence, the count's word: `Offline · 3 waiting`. */
  countNoun?: string;
  tone?: 'normal' | 'strong' | 'fail';
  /** The tooltip: what it means now. */
  detail?: string;
}

interface SyncStatusPresenterProps {
  status: SyncStatusView;
  /**
   * Every label it can show: all take the same place, so the status is as
   * wide as the longest and never shifts what's beside it.
   */
  labels: readonly string[];
  /** A long run that can stop: a ⊘ button slides in before the status. */
  cancel?: { label: string; onCancel: () => void };
  /** Set when there are changes to list: the status opens them. */
  onOpen?: () => void;
  /** The list of changes, floating under the status (anchored on `anchorRef`). */
  popover?: ReactNode;
  anchorRef?: Ref<HTMLSpanElement>;
  /** `row` in the sidebar's footer, `dot` on its rail (`StatusButton`). */
  shape?: StatusShape;
}

/** `● Synced 2 min ago`; `Offline · 3 waiting` opens the changes not in Jira. */
export function SyncStatusPresenter({
  status,
  labels,
  cancel,
  onOpen,
  popover,
  anchorRef,
  shape,
}: SyncStatusPresenterProps) {
  const { lead } = status;
  return (
    <span
      ref={anchorRef}
      className={
        shape === 'row' ? `${styles.status} ${styles.row}` : styles.status
      }
    >
      {cancel && shape !== 'dot' && (
        <ToolButton
          testId="sync-status-cancel"
          size="sm"
          icon="ban"
          label={cancel.label}
          enter
          onClick={cancel.onCancel}
        />
      )}
      <StatusButton
        testId="sync-status"
        lead={
          'dot' in lead ? (
            <Dot tone={lead.dot} />
          ) : (
            <Icon name={lead.icon} size="sm" />
          )
        }
        spin={'icon' in lead && lead.spin}
        label={status.label}
        labels={labels}
        count={status.count}
        countNoun={status.countNoun}
        tone={status.tone}
        shape={shape}
        title={status.detail ?? status.label}
        pressed={!!popover}
        onClick={onOpen}
      />
      {popover}
    </span>
  );
}
