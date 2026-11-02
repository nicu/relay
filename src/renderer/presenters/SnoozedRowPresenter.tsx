import {
  Button,
  EntryRow,
  Text,
  ToneIcon,
  type IssueLinkActions,
} from '../primitives';
import type { IssueTypeView } from '../view-models/issueRow';
import { IssueKeyPresenter } from './IssueKeyPresenter';

interface SnoozedRowPresenterProps {
  issueKey: string;
  title: string;
  until: string;
  onWake: () => void;
  /** Makes the key a quiet issue link (out of the tab order, like other rows). */
  keyLink?: IssueLinkActions & { href: string };
  /** The issue's type, drawn as an icon before the key. */
  type?: IssueTypeView;
  /** Selected, and the keyboard cursor, in a list of its own. */
  selected?: boolean;
  focused?: boolean;
}

/** A snoozed entry: what it waits for, and a way to bring it back now. */
export function SnoozedRowPresenter({
  issueKey,
  title,
  until,
  onWake,
  keyLink,
  type,
  selected,
  focused,
}: SnoozedRowPresenterProps) {
  return (
    <EntryRow
      testId={{ id: 'snoozed-item', 'data-issue-key': issueKey }}
      dim
      selected={selected}
      focused={focused}
      icon={<ToneIcon name="clock" tone="faint" />}
      title={
        <>
          <IssueKeyPresenter
            issueKey={issueKey}
            keyLink={keyLink}
            type={type}
          />
          <Text testId="snoozed-item-title" variant="entryTitle" truncate>
            {title}
          </Text>
        </>
      }
      detail={
        <Text testId="snoozed-item-until" variant="entryText" truncate>
          {until}
        </Text>
      }
      end={
        <span onMouseDown={(event) => event.stopPropagation()}>
          <Button testId="snoozed-item-wake" onClick={onWake}>
            Bring back
          </Button>
        </span>
      }
    />
  );
}
