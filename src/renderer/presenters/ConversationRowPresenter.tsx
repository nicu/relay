import { Dot, EntryRow, IssueTypeIcon, Text, ToneIcon } from '../primitives';
import type { HistoryRowView } from '../view/assistantPageShape';
import { IssueKeyPresenter } from './IssueKeyPresenter';
import styles from './ConversationRowPresenter.module.css';

interface ConversationRowPresenterProps {
  view: HistoryRowView;
  /** The chat open in the page. */
  selected: boolean;
  /** The keyboard cursor. */
  focused: boolean;
}

/**
 * One chat in the Assistant page's history: its issue's type (⚡ an epic,
 * ✦ a general chat, a calendar for a scheduled one), key (text, not a
 * link: the row opens the chat) and title, its
 * age, then the last thing said. While a draft waits for review the
 * title is bold and a violet dot leads the age; the icon stays the type.
 */
export function ConversationRowPresenter({
  view,
  selected,
  focused,
}: ConversationRowPresenterProps) {
  const icon =
    view.group === 'scheduled' ? (
      <ToneIcon name="calendar" tone="faint" size="row" />
    ) : view.type ? (
      <IssueTypeIcon kind={view.type.kind} label={view.type.name} />
    ) : (
      <ToneIcon name="sparkle" tone="faint" size="row" />
    );
  return (
    <EntryRow
      selected={selected}
      focused={focused}
      icon={icon}
      title={
        <>
          {view.issueKey && <IssueKeyPresenter issueKey={view.issueKey} />}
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
      end={
        <span
          className={styles.end}
          title={view.waiting ? 'A draft waits for your review' : undefined}
        >
          {view.waiting && <Dot tone="rev" />}
          <Text variant="entryAge">{view.age}</Text>
        </span>
      }
    />
  );
}
