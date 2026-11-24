import { EntryRow, Text, ToneIcon } from '../primitives';
import type { HistoryRowView } from '../view-models/assistantHistory';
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
 * One chat in the Assistant page's history: its mark (✦ a chat, a rule's,
 * a calendar for a scheduled one), the issues it tags (keys as text, not
 * links: the row opens the chat; the first two, then `+N`) and title, its
 * age, then the last thing said. Its state leads the age
 * (`ChatStatePresenter`): the writing dots while it answers, a violet dot
 * and a bold title while it needs you; the icon stays the mark. When the
 * last thing went to an outside app, `↗` and that app say so.
 */
export function ConversationRowPresenter({
  view,
  selected,
  focused,
}: ConversationRowPresenterProps) {
  return (
    <EntryRow
      testId={{
        id: 'chat-row',
        'data-chat-id': view.id,
        'data-external': view.external ? 'true' : undefined,
      }}
      selected={selected}
      focused={focused}
      icon={<ToneIcon name={view.lead.icon} tone="faint" size="row" />}
      title={
        <>
          {view.tags.map((key) => (
            <IssueKeyPresenter
              key={key}
              issueKey={key}
              testId="chat-row-tag"
            />
          ))}
          {view.moreTags > 0 && (
            <Text testId="chat-row-more-tags" variant="entryAge">
              +{view.moreTags}
            </Text>
          )}
          <Text
            testId="chat-row-title"
            variant={view.needsYou ? 'entryTitleUnread' : 'entryTitle'}
            truncate
          >
            {view.title}
          </Text>
        </>
      }
      detail={
        <Text testId="chat-row-detail" variant="entryText" truncate>
          {view.actor && (
            <Text testId="chat-row-actor" variant="entryActor">
              {view.actor}{' '}
            </Text>
          )}
          {view.detail}
        </Text>
      }
      end={
        <span className={styles.end}>
          {view.state && <ChatStatePresenter state={view.state} />}
          {view.external && (
            <ToneIcon name="arrow-up-right" tone="faint" size="row" />
          )}
          <Text testId="chat-row-age" variant="entryAge">
            {view.age}
          </Text>
        </span>
      }
    />
  );
}
