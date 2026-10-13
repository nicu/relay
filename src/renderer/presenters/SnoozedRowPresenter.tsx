import {
  Button,
  ListRow,
  Text,
  ToneIcon,
  type IssueLinkActions,
} from '../primitives';
import type { IssueTypeView } from '../view/issueShape';
import { IssueKeyPresenter } from './IssueKeyPresenter';
import styles from './InboxRowPresenter.module.css';

interface SnoozedRowPresenterProps {
  issueKey: string;
  title: string;
  until: string;
  onWake: () => void;
  /** Makes the key a quiet issue link (out of the tab order, like other rows). */
  keyLink?: IssueLinkActions & { href: string };
  /** The issue's type, drawn as an icon before the key. */
  type?: IssueTypeView;
}

/** A snoozed entry: what it waits for, and a way to bring it back now. */
export function SnoozedRowPresenter({
  issueKey,
  title,
  until,
  onWake,
  keyLink,
  type,
}: SnoozedRowPresenterProps) {
  return (
    <ListRow tone="entry" dim>
      <span className={styles.icon}>
        <ToneIcon name="clock" tone="faint" />
      </span>
      <span className={styles.body}>
        <span className={styles.line}>
          <IssueKeyPresenter
            issueKey={issueKey}
            keyLink={keyLink}
            type={type}
          />
          <Text variant="entryTitle" truncate>
            {title}
          </Text>
        </span>
        <span className={styles.line}>
          <Text variant="entryText" truncate>
            {until}
          </Text>
        </span>
      </span>
      <span
        className={styles.end}
        onMouseDown={(event) => event.stopPropagation()}
      >
        <Button onClick={onWake}>Bring back</Button>
      </span>
    </ListRow>
  );
}
