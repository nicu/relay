import { Dot, Pressable, Text, ToolButton, type DotTone } from '../primitives';
import styles from './SyncStatusPresenter.module.css';

interface SyncStatusPresenterProps {
  tone: DotTone;
  label: string;
  /**
   * Every label it can show: all take the same place, so the status is as
   * wide as the longest and never shifts what's beside it.
   */
  labels: readonly string[];
  /** The tooltip: what it's doing ("Fetching everything · images 12 / 85"). */
  detail?: string;
  /** A long run that can stop: a ⊘ button slides in before the dot. */
  cancel?: { label: string; onCancel: () => void };
  /** Set when the status opens more (changes not in Jira yet): it's a button. */
  onOpen?: () => void;
}

/** `● Synced` in the title bar; `⊘ ● Syncing…` while a long run can stop. */
export function SyncStatusPresenter({
  tone,
  label,
  labels,
  detail,
  cancel,
  onOpen,
}: SyncStatusPresenterProps) {
  const content = (
    <>
      <Dot tone={tone} />
      <span className={styles.labels}>
        {labels.map((text) => (
          <span
            key={text}
            className={text === label ? undefined : styles.hidden}
            aria-hidden={text === label ? undefined : true}
          >
            <Text variant="status">{text}</Text>
          </span>
        ))}
      </span>
    </>
  );
  return (
    <span className={styles.status}>
      {cancel && (
        <ToolButton
          size="sm"
          icon="ban"
          label={cancel.label}
          enter
          onClick={cancel.onCancel}
        />
      )}
      {onOpen ? (
        <Pressable className={styles.label} title={detail} onClick={onOpen}>
          {content}
        </Pressable>
      ) : (
        <span className={styles.label} role="status" title={detail}>
          {content}
        </span>
      )}
    </span>
  );
}
