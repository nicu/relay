import {
  conversationTurn,
  type ConversationPlace,
} from '../../shared/conversation-place';
import { bindingLabel } from '../../shared/keymap';
import { useRecipes } from '../data/useRecipes';
import { useAnswerMenu } from '../hooks/useAnswerMenu';
import { runCommand } from '../hooks/useCommands';
import { useConversationActions } from '../hooks/useConversationActions';
import { useIssueLinks } from '../hooks/useIssueLinks';
import { useMentionedIssueRefs } from '../hooks/useMentionedIssueRefs';
import { useNow } from '../hooks/useNow';
import { usePlatform } from '../hooks/usePlatform';
import { useShownConversationCommands } from '../hooks/useShownConversationCommands';
import { useStore } from '../hooks/useStore';
import { IssueThreadPresenter } from '../presenters/IssueThreadPresenter';
import { chatTarget, waitingDraft } from '../../shared/conversations';
import {
  conversationEntries,
  type ConversationEntryView,
  stoppedEntry,
  turnEntry,
} from '../view-models/conversationEntries';
import { messageShape } from '../view-models/conversationMessage';
import { ConversationEntryContainer } from './ConversationEntryContainer';
import { ThreadListContainer, type ThreadRow } from './ThreadListContainer';

/**
 * A chat's turns as a thread (reference/assistant-current §2), the turn in
 * progress last. Every action is a command or an undoable mutation
 * (`useConversationActions`); what each row offers is `messageShape`'s. A
 * field suggestion is reviewed in its field: the chat says `Suggested in
 * Description · Show`.
 */
export function ConversationThreadContainer({
  place,
  page,
}: {
  place: ConversationPlace;
  page?: boolean;
}) {
  const { detail } = place;
  const conversation = detail?.conversation;
  // The one issue it is for: where a plain answer posts as a comment.
  const issueKey = conversation
    ? (chatTarget(conversation) ?? undefined)
    : undefined;
  const messages = detail?.messages ?? [];
  const { platform } = usePlatform();
  const recipes = useRecipes().data;
  const turns = useStore('assistant.turns');
  const turn = conversationTurn(turns, place);
  // Seconds while a turn runs; ages after.
  const now = useNow(turn ? 1000 : 60_000);
  const linkFor = useIssueLinks();
  const issueRef = useMentionedIssueRefs(detail?.messages);
  const hasRepos = (useStore('app.preferences')?.repositories.length ?? 0) > 0;

  const { actions, edit } = useConversationActions({
    conversation,
    issueKey,
    messages,
  });
  const context = { busy: !!turn, issueKey, hasRepos };
  const waitingId = waitingDraft(messages)?.id;
  const lastId = messages.findLast((m) => m.role === 'assistant')?.id;
  const menu = useAnswerMenu(actions, { ...context, waitingId, lastId });
  useShownConversationCommands({
    actions,
    messages,
    waitingId,
    lastId,
    editingId: edit.editing?.id,
    turning: !!turn,
    stoppable: !!conversation,
    issueKey,
  });

  const stopped = turn ? null : stoppedEntry(turns, conversation?.id, messages);
  const all: ConversationEntryView[] = [
    ...conversationEntries(messages, recipes, now),
    ...(turn ? [turnEntry(turn, now)] : []),
    ...(stopped ? [stopped] : []),
  ];
  const rows: ThreadRow[] = all.map((entry) => {
    const answer = entry.kind === 'answer' && !entry.error;
    const editing = edit.editing?.id === entry.id ? edit.editing : null;
    return {
      id: entry.id,
      menu: answer ? (at) => menu.show(entry, at) : undefined,
      remove: answer ? () => actions.discard(entry.id) : undefined,
      draw: (focused) => (
        <ConversationEntryContainer
          entry={entry}
          shape={messageShape(entry, actions, context)}
          conversationId={conversation?.id}
          hasRule={!!messages.find((m) => m.id === entry.id)?.rule}
          focused={focused || menu.menuFor === entry.id}
          page={page}
          linkFor={linkFor}
          onOpenUrl={(url) => void runCommand('app.openExternal', { url })}
          issueRef={issueRef}
          onContextMenu={
            answer
              ? (event) => {
                  event.preventDefault();
                  menu.show(entry, { x: event.clientX, y: event.clientY });
                }
              : undefined
          }
          edit={
            editing
              ? {
                  doc: editing.doc,
                  saveShortcut: bindingLabel('Mod+Enter', platform),
                  onChange: (doc) => edit.change(entry.id, doc),
                  onSave: edit.save,
                  onCancel: edit.cancel,
                }
              : undefined
          }
        />
      ),
    };
  });

  return (
    <IssueThreadPresenter
      state="ready"
      empty=""
      list={
        <ThreadListContainer
          label={
            issueKey ? `Assistant conversation on ${issueKey}` : 'Conversation'
          }
          rows={rows}
          outerScroll
          // A chat: kept at the newest while the user is there; asking
          // (a new question) scrolls to it.
          followEnd
          toEndOn={messages.findLast((m) => m.role === 'user')?.id}
        />
      }
    />
  );
}
