import { EntryRow, IssueTypeIcon, Text, ToneIcon } from '../primitives';
import type { HistoryRowView } from '../view/assistantPageShape';
import { ChatStatePresenter } from './ChatStatePresenter';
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
 * age, then the last thing said. Its state leads the age
 * (`ChatStatePresenter`): the writing dots while it answers, a violet dot
 * and a bold title while it needs you; the icon stays the type. When the
 * last thing went to an outside app, `↗` and that app say so.
 */
export function ConversationRowPresenter({
  view,
  selected,
  focused,
}: ConversationRowPresenterProps) {
  const icon =
    view.group === 'scheduled' ? (
      <ToneIcon name="calendar" tone="faint" size="row" />
    ) : view.group === 'rules' ? (
      <ToneIcon name="rule" tone="faint" size="row" />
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
            variant={
              view.state === 'needsYou' ? 'entryTitleUnread' : 'entryTitle'
            }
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
        <span className={styles.end}>
          {view.state && <ChatStatePresenter state={view.state} />}
          {view.external && (
            <ToneIcon name="arrow-up-right" tone="faint" size="row" />
          )}
          <Text variant="entryAge">{view.age}</Text>
        </span>
      }
    />
  );
}
