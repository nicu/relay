import {
  EntryRow,
  IssueTypeIcon,
  Text,
  ToneIcon,
  type IssueLinkActions,
} from '../primitives';
import type { HistoryRowView } from '../view/assistantPageShape';
import { IssueKeyPresenter } from './IssueKeyPresenter';

interface ConversationRowPresenterProps {
  view: HistoryRowView;
  /** The chat open in the page. */
  selected: boolean;
  /** The keyboard cursor. */
  focused: boolean;
  keyLink?: IssueLinkActions & { href: string };
}

/**
 * One chat in the Assistant page's history: its issue's type (⚡ an epic,
 * ✦ a general chat, a calendar for a scheduled one), key and title, its
 * age, then the last thing said. Violet while a draft waits for review.
 */
export function ConversationRowPresenter({
  view,
  selected,
  focused,
  keyLink,
}: ConversationRowPresenterProps) {
  const icon =
    view.group === 'scheduled' ? (
      <ToneIcon
        name="calendar"
        tone={view.waiting ? 'rev' : 'faint'}
        size="row"
      />
    ) : view.type && !view.waiting ? (
      <IssueTypeIcon kind={view.type.kind} label={view.type.name} />
    ) : (
      <ToneIcon
        name="sparkle"
        tone={view.waiting ? 'rev' : 'faint'}
        size="row"
      />
    );
  return (
    <EntryRow
      selected={selected}
      focused={focused}
      icon={icon}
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
