import {
  Button,
  HeaderBar,
  IssueLink,
  IssueTypeIcon,
  Text,
  type IssueLinkActions,
} from '../primitives';
import { isIssueKey } from './LinkedTextPresenter';
import type { IssueTypeView } from '../view/issueShape';
import styles from './SnoozedListPresenter.module.css';

interface SnoozedListPresenterProps {
  /** `issueKey` is a Jira key, or `Worklog` for day checks. */
  items: {
    id: string;
    issueKey: string;
    type?: IssueTypeView;
    title: string;
    until: string;
  }[];
  /** Turns keys into issue links. */
  linkFor?: (key: string) => IssueLinkActions & { href: string };
  /** Bring an item back into the inbox now. */
  onWake?: (id: string) => void;
}

/** The detail panel when the inbox is empty: what's snoozed and until when. */
export function SnoozedListPresenter({
  items,
  linkFor,
  onWake,
}: SnoozedListPresenterProps) {
  return (
    <>
      <HeaderBar>
        <Text variant="heading">Snoozed</Text>
        <Text variant="total">{items.length}</Text>
      </HeaderBar>
      <div className={styles.list}>
        {items.map((item) => (
          <div key={item.id} className={styles.item}>
            <span className={styles.text}>
              <span className={styles.line}>
                <span className={styles.key}>
                  {item.type && (
                    <IssueTypeIcon
                      kind={item.type.kind}
                      label={item.type.name}
                      size="sm"
                    />
                  )}
                  <Text variant="issueKey">
                    {linkFor && isIssueKey(item.issueKey) ? (
                      <IssueLink
                        issueKey={item.issueKey}
                        {...linkFor(item.issueKey)}
                      />
                    ) : (
                      item.issueKey
                    )}
                  </Text>
                </span>
                <Text variant="detail" truncate>
                  {item.title}
                </Text>
              </span>
              <Text variant="meta">{item.until}</Text>
            </span>
            {onWake && (
              <Button variant="flat" onClick={() => onWake(item.id)}>
                Bring back
              </Button>
            )}
          </div>
        ))}
      </div>
    </>
  );
}
