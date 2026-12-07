import type { StatusKind } from '../../shared/workflow';
import {
  EntryRow,
  StatusIcon,
  Text,
  ToneIcon,
  type IconName,
  type IconTone,
  type IssueLinkActions,
} from '../primitives';
import { LinkedTextPresenter } from './LinkedTextPresenter';
import type { IssueTypeView } from '../view-models/issueRow';
import { IssueKeyPresenter } from './IssueKeyPresenter';

type LinkFor = (key: string) => IssueLinkActions & { href: string };

export interface InboxRowProps {
  issueKey: string;
  title: string;
  /** Who did it, shown before `text`. */
  actor?: string;
  text: string;
  age: string;
  icon: IconName;
  tone: IconTone;
  unread: boolean;
  /** The title's weight, as unread or not. */
  titleVariant: 'entryTitle' | 'entryTitleUnread';
  /** The checkbox's accessible name. */
  selectLabel: string;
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
  /** The issue's type, drawn as an icon before the key. */
  type?: IssueTypeView;
  /** Where its issue is now: its status icon before the key, Jira's name its label. */
  status?: { kind: StatusKind; name: string };
  /** Turns keys inside the event text into quiet links. */
  linkFor?: LinkFor;
}

/** One inbox entry: why it's here on two lines, newest event and its age. */
export function InboxRowPresenter({
  issueKey,
  title,
  actor,
  text,
  age,
  icon,
  tone,
  unread,
  titleVariant,
  selectLabel,
  open,
  focused,
  checked,
  picking,
  onToggleCheck,
  keyLink,
  type,
  status,
  linkFor,
}: InboxRowProps) {
  return (
    <EntryRow
      testId={{ id: 'inbox-item', 'data-issue-key': issueKey }}
      selected={open}
      focused={focused}
      lead={{
        unread,
        checked,
        picking,
        onToggleCheck,
        label: selectLabel,
      }}
      icon={<ToneIcon name={icon} tone={tone} size="row" />}
      title={
        <>
          {status && (
            <StatusIcon
              testId="inbox-item-status"
              kind={status.kind}
              label={status.name}
            />
          )}
          <IssueKeyPresenter
            testId="inbox-item-key"
            issueKey={issueKey}
            keyLink={keyLink}
            type={type}
          />
          <Text testId="inbox-item-title" variant={titleVariant} truncate>
            {title}
          </Text>
        </>
      }
      detail={
        <Text testId="inbox-item-summary" variant="entryText" truncate>
          {actor && (
            <Text testId="inbox-item-actor" variant="entryActor">
              {actor}{' '}
            </Text>
          )}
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
      }
      end={
        <Text testId="inbox-item-age" variant="entryAge">
          {age}
        </Text>
      }
    />
  );
}
