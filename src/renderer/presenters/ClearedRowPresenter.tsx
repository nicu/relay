import { Text, ToneIcon, type IssueLinkActions } from '../primitives';
import type { ClearedView } from '../view-models/inboxTree';
import { IssueKeyPresenter } from './IssueKeyPresenter';
import styles from './ClearedRowPresenter.module.css';

/** `▢ ONE-12  Marked done  ✓`: an item cleared today. */
export function ClearedRowPresenter({
  item,
  keyLink,
}: {
  item: ClearedView;
  /** `label` is an issue key: it links to the issue. */
  keyLink?: IssueLinkActions & { href: string };
}) {
  return (
    <span
      data-testid="cleared-row"
      data-item-id={item.id}
      className={styles.row}
    >
      <span className={styles.key}>
        {item.issueKey ? (
          <IssueKeyPresenter
            testId="cleared-row-key"
            issueKey={item.issueKey}
            type={item.type}
            keyLink={keyLink}
          />
        ) : (
          <Text testId="cleared-row-key" variant="meta">
            {item.label}
          </Text>
        )}
      </span>
      <span className={styles.text}>
        <Text testId="cleared-row-text" variant="detailMuted" truncate>
          {item.text}
        </Text>
      </span>
      <ToneIcon name="check" tone="ok" size="sm" />
    </span>
  );
}
