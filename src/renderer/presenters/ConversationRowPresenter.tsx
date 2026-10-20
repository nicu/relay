import { EntryRow, Text, ToneIcon, type IssueLinkActions } from '../primitives';
import type { ConversationRowView } from '../view/assistantShape';
import { IssueKeyPresenter } from './IssueKeyPresenter';

interface ConversationRowPresenterProps {
  view: ConversationRowView;
  /** The conversation open in the panel. */
  selected: boolean;
  /** The keyboard cursor. */
  focused: boolean;
  keyLink?: IssueLinkActions & { href: string };
}

/**
 * One conversation on the Assistant page: its issue and title, the last
 * thing said, and its age. Violet while a draft waits for review.
 */
export function ConversationRowPresenter({
  view,
  selected,
  focused,
  keyLink,
}: ConversationRowPresenterProps) {
  return (
    <EntryRow
      selected={selected}
      focused={focused}
      icon={
        <ToneIcon
          name={view.scheduled ? 'clock' : 'sparkle'}
          tone={view.waiting ? 'rev' : 'faint'}
          size="row"
        />
      }
      title={
        <>
          {view.issueKey && (
            <IssueKeyPresenter issueKey={view.issueKey} keyLink={keyLink} />
          )}
          <Text
            variant={view.waiting ? 'entryTitleUnread' : 'entryTitle'}
            truncate
          >
            {view.title}
          </Text>
        </>
      }
      detail={
        <Text variant="entryText" truncate>
          {view.actor && <Text variant="entryActor">{view.actor} </Text>}
          {view.detail}
        </Text>
      }
      end={<Text variant="entryAge">{view.age}</Text>}
    />
  );
}
