import {
  EntryRow,
  StatePill,
  Text,
  ToneIcon,
  type IssueLinkActions,
} from '../primitives';
import type { MailChipView } from '../view/mailShape';
import { IssueKeyPresenter } from './IssueKeyPresenter';

type LinkFor = (key: string) => IssueLinkActions & { href: string };

interface MailThreadRowPresenterProps {
  subject: string;
  /** Who wrote last, before the gist. */
  sender: string;
  /** The latest message's main ideas, or why there's no text. */
  gist: string;
  age: string;
  /** Action, urgency, Due, after the subject. */
  chips: MailChipView[];
  /** The issues it's linked to, after the chips. */
  keys: string[];
  /** It still asks you something: the subject in bold. */
  asksYou: boolean;
  /** The open thread (shown in the side panel). */
  open: boolean;
  /** The keyboard cursor. */
  focused: boolean;
  linkFor: LinkFor;
}

/**
 * One thread on the Mail page: its subject, signals and linked keys on the
 * first line, who wrote last and what they said on the second, its age.
 */
export function MailThreadRowPresenter({
  subject,
  sender,
  gist,
  age,
  chips,
  keys,
  asksYou,
  open,
  focused,
  linkFor,
}: MailThreadRowPresenterProps) {
  return (
    <EntryRow
      selected={open}
      focused={focused}
      icon={<ToneIcon name="mail" tone="faint" size="row" />}
      title={
        <>
          <Text variant={asksYou ? 'entryTitleUnread' : 'entryTitle'} truncate>
            {subject}
          </Text>
          {chips.map((chip) => (
            <span key={chip.id} title={chip.title}>
              <StatePill tone={chip.tone}>{chip.label}</StatePill>
            </span>
          ))}
          {keys.map((key) => (
            <IssueKeyPresenter
              key={key}
              issueKey={key}
              keyLink={linkFor(key)}
            />
          ))}
        </>
      }
      detail={
        <Text variant="entryText" truncate>
          <Text variant="entryActor">{sender} </Text>
          {gist}
        </Text>
      }
      end={<Text variant="entryAge">{age}</Text>}
    />
  );
}
