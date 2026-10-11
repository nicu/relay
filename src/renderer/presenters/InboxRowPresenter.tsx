import {
  IssueLink,
  ListRow,
  Text,
  ToneIcon,
  type IconName,
  type IconTone,
  type IssueLinkActions,
} from '../primitives';
import { LinkedTextPresenter } from './LinkedTextPresenter';
import styles from './InboxRowPresenter.module.css';

type LinkFor = (key: string) => IssueLinkActions & { href: string };

export interface InboxRowProps {
  issueKey: string;
  title: string;
  /** Who did it, shown before `text`. */
  actor?: string;
  text: string;
  age: string;
  /** `+3` when the item holds more events than the one shown. */
  more?: string;
  icon: IconName;
  tone: IconTone;
  unread: boolean;
  /** The open item (shown in the detail panel). */
  open: boolean;
  /** The keyboard cursor. */
  focused: boolean;
  /** Ticked for a bulk action, and whether anything is. */
  checked: boolean;
  picking: boolean;
  /** `range`: Shift-click on the checkbox. */
  onToggleCheck: (range: boolean) => void;
  keyLink?: IssueLinkActions & { href: string };
  /** Turns keys inside the event text into quiet links. */
  linkFor?: LinkFor;
  /** Left out of a dry run's apply: drawn faded (the text says why). */
  leftOut?: boolean;
}

/** One inbox entry: why it's here on two lines, newest event and its age. */
export function InboxRowPresenter({
  issueKey,
  title,
  actor,
  text,
  age,
  more,
  icon,
  tone,
  unread,
  open,
  focused,
  checked,
  picking,
  onToggleCheck,
  keyLink,
  linkFor,
  leftOut,
}: InboxRowProps) {
  return (
    <ListRow
      tone="entry"
      selected={open}
      focused={focused}
      excluded={leftOut}
      lead={{
        unread,
        checked,
        picking,
        onToggleCheck,
        label: `Select ${issueKey}`,
      }}
    >
      <span className={styles.icon}>
        <ToneIcon name={icon} tone={tone} size="header" />
      </span>
      <span className={styles.body}>
        <span className={styles.line}>
          {keyLink ? (
            <Text variant="issueKey">
              <IssueLink issueKey={issueKey} focusable={false} {...keyLink} />
            </Text>
          ) : (
            <Text variant="issueKey">{issueKey}</Text>
          )}
          <Text variant={unread ? 'entryTitleUnread' : 'entryTitle'} truncate>
            {title}
          </Text>
        </span>
        <span className={styles.line}>
          <Text variant="entryText" truncate>
            {actor && <Text variant="entryActor">{actor} </Text>}
            {linkFor ? (
              <LinkedTextPresenter
                text={text}
                linkFor={linkFor}
                variant="quiet"
              />
            ) : (
              text
            )}
          </Text>
        </span>
      </span>
      <span className={styles.end}>
        <Text variant="age">{age}</Text>
        {more && <Text variant="total">{more}</Text>}
      </span>
    </ListRow>
  );
}
