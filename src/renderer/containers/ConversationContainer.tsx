import { keyInText } from '../../shared/new-issue';
import { useCallback, useMemo, useState, type ReactNode } from 'react';
import { useIssuesDetails } from '../data/useAssistantContext';
import type { IssueRefView } from '../presenters/IssueKeyPresenter';
import { mentionedKeys } from '../view/assistantPageShape';
import { issueTypeView } from '../view/issueShape';
import { activeTurnOf, type AssistantTurn } from '../../shared/assistant';
import type {
  ConversationDetail,
  ConversationScope,
} from '../../shared/conversations';
import { bindingLabel } from '../../shared/keymap';
import { markdownAdf } from '../../shared/markdown-adf';
import {
  adfToEditor,
  editorToAdf,
  type RichNode,
} from '../../shared/rich-text';
// Until `adfMarkdown` moves to shared (contract request): pure, no Jira calls.
import { adfMarkdown } from '../../shared/adf';
import { useMutation } from '../data/useMutation';
import { useRecipes } from '../data/useRecipes';
import { runCommand, useCommandHandler } from '../hooks/useCommands';
import { useContextMenu } from '../hooks/useContextMenu';
import { useIssueLinks } from '../hooks/useIssueLinks';
import { useNow } from '../hooks/useNow';
import { usePlatform } from '../hooks/usePlatform';
import { useStore } from '../hooks/useStore';
import { ConversationMessagePresenter } from '../presenters/ConversationMessagePresenter';
import {
  ConversationStartPresenter,
  type StarterView,
} from '../presenters/ConversationStartPresenter';
import { IssueThreadPresenter } from '../presenters/IssueThreadPresenter';
import { TextEditPresenter } from '../presenters/TextEditPresenter';
import { RichTextEditor, type MenuPoint } from '../primitives';
import {
  conversationEntries,
  sourceRow,
  sourcesView,
  stoppedEntry,
  turnEntry,
  waitingDraft,
  type ConversationEntryView,
} from '../view/assistantShape';
import { ConversationHandoffContainer } from './ConversationHandoffContainer';
import { RepoQuestionContainer } from './RepoQuestionContainer';
import { TurnCallsContainer } from './TurnCallsContainer';
import { RuleCardContainer } from './RuleCardContainer';
import { ThreadListContainer, type ThreadRow } from './ThreadListContainer';

const openUrl = (url: string) => void runCommand('app.openExternal', { url });

/**
 * Where a conversation is: an issue's (made on first use), a general one,
 * or a new chat (made by its first question or recipe, `startNewChat`).
 * Before its row loads, `conversationId` names it when known, and `fresh`
 * marks a new chat (+) that is no other chat's.
 */
export type ConversationPlace = (
  | { issueKey: string; detail: ConversationDetail | null }
  | {
      issueKey?: undefined;
      detail: ConversationDetail | null;
      /**
       * A general chat about this, made by its first question or starter
       * (a rule's, beside it on the Rules page); none: a new chat, about
       * what `#` picks.
       */
      scope?: ConversationScope;
    }
) & {
  conversationId?: string;
  fresh?: boolean;
  /** What the start state and the box name instead (`“Summary”`). */
  subject?: string;
};

/**
 * The conversation's turn in progress: its own, by id once known; an
 * issue's first chat's before its row has loaded (any on the issue); none
 * for a new chat, so another chat's turn never shows in it.
 */
export function conversationTurn(
  turns: Record<string, AssistantTurn> | undefined,
  place: ConversationPlace,
): AssistantTurn | null {
  if (place.detail) return activeTurnOf(turns, place.detail.conversation.id);
  if (place.conversationId) return activeTurnOf(turns, place.conversationId);
  if (!place.issueKey || place.fresh) return null;
  return (
    Object.values(turns ?? {}).find(
      (turn) =>
        turn.issueKey === place.issueKey &&
        (turn.state === 'queued' || turn.state === 'running'),
    ) ?? null
  );
}

/** Something asked, or a turn on its way: the chat shows its thread. */
export function conversationStarted(
  turns: Record<string, AssistantTurn> | undefined,
  place: ConversationPlace,
): boolean {
  return (
    !!conversationTurn(turns, place) ||
    conversationEntries(place.detail?.messages ?? [], undefined, 0).length > 0
  );
}

/**
 * A conversation with the Assistant, drawn the same wherever it sits (the
 * side panel, the Assistant page): its turns as a thread
 * (reference/assistant-current §2), the turn in progress last. Before
 * anything is asked (`conversationStarted`), `ConversationStartPresenter`:
 * what the chat is about, the `box` where the caller puts it there, and
 * the `starters`. Every action is a command or an undoable
 * mutation: a question's Edit (`assistant.editQuestion`, into the
 * composer) and Copy, a recipe's Run again (`assistant.runRecipe`); an
 * answer's primary (`assistant.applyDraft`; a discarded field draft's Use
 * as, `messageDraftState`), Post as comment (`assistant.addAsComment`),
 * Edit (in place, `messageDraftEdit`), Copy, Regenerate, Discard
 * (`messageDraftState`; a plain answer `messageDelete`), Stop, Continue,
 * Retry. A field suggestion is reviewed in its field: the chat says
 * `Suggested in Description · Show`. A repository question is
 * `RepoQuestionContainer`; a proposed rule, `RuleCardContainer`. The composer under it is
 * `ConversationComposerContainer`.
 */
export function ConversationContainer({
  page,
  box,
  starters,
  onStarter,
  ...place
}: ConversationPlace & {
  /** The Assistant page's chat: the answers' prose a step larger. */
  page?: boolean;
  /** The ask box, in the start state (the Assistant page's empty chat). */
  box?: ReactNode;
  /** Recipes to start with (`useAssistantRecipes`), while nothing is asked. */
  starters?: StarterView[];
  onStarter?: (recipeId: string) => void;
}) {
  const { detail, issueKey } = place;
  const conversation = detail?.conversation;
  const { platform, acceleratorFor } = usePlatform();
  const recipes = useRecipes().data;
  const turns = useStore('assistant.turns');
  const turn = conversationTurn(turns, place);
  // Seconds while a turn runs; ages after.
  const now = useNow(turn ? 1000 : 60_000);
  const linkFor = useIssueLinks();
  // Every key the chat names, led by its type's icon once Relay holds the
  // issue (no status: a key in text shows none elsewhere).
  // Answers only: a question or a tool's output quotes whatever Jira holds.
  const said = detail?.messages;
  const keys = useMemo(() => mentionedKeys(said ?? []), [said]);
  const held = useIssuesDetails(keys);
  const issueRef = useCallback(
    (key: string): IssueRefView | undefined => {
      const issue = held.get(key)?.issue;
      return issue ? { type: issueTypeView(issue.type) } : undefined;
    },
    [held],
  );
  const openMenu = useContextMenu();
  const hasRepos = (useStore('app.preferences')?.repositories.length ?? 0) > 0;

  const editDraft = useMutation('messageDraftEdit');
  const draftState = useMutation('messageDraftState');
  const deleteMessage = useMutation('messageDelete');
  const addComment = useMutation('issueCommentAdd');
  const [menuFor, setMenuFor] = useState<string | null>(null);
  // The answer being edited in place: its id and the text so far.
  const [editing, setEditing] = useState<{ id: string; doc: RichNode } | null>(
    null,
  );

  // In this conversation (an issue's is made on its first run).
  const runRecipe = (recipeId: string) =>
    void runCommand('assistant.runRecipe', {
      recipeId,
      ...(conversation ? { conversationId: conversation.id } : { issueKey }),
    });

  const messages = detail?.messages ?? [];
  const entries = conversationEntries(messages, recipes, now);
  const stopped = turn ? null : stoppedEntry(turns, conversation?.id, messages);
  const started = conversationStarted(turns, place);

  const messageOf = (id: string) => messages.find((m) => m.id === id);
  const copy = (text: string) => void runCommand('app.copyText', { text });

  const apply = (id: string) =>
    void runCommand('assistant.applyDraft', { messageId: id });
  const regenerate = (id: string) =>
    void runCommand('assistant.regenerate', { messageId: id });
  const discard = (id: string) => {
    if (messageOf(id)?.draft) void draftState.run({ id, state: 'discarded' });
    else void deleteMessage.run({ id });
  };
  const restore = (id: string) => void draftState.run({ id, state: 'draft' });
  const startEdit = (id: string) => {
    const message = messageOf(id);
    const text = message?.draft?.text ?? message?.text ?? '';
    setEditing({ id, doc: adfToEditor(markdownAdf(text)) });
  };
  const saveEdit = () => {
    if (!editing) return;
    const text = adfMarkdown(editorToAdf(editing.doc));
    setEditing(null);
    void editDraft.run({ id: editing.id, text });
  };
  const stop = () =>
    conversation &&
    void runCommand('assistant.stop', { conversationId: conversation.id });
  // A stopped turn again: its recipe, else its question asked again.
  const continueStopped = (recipeId?: string) => {
    if (!conversation) return;
    if (recipeId) {
      void runCommand('assistant.runRecipe', {
        recipeId,
        conversationId: conversation.id,
      });
      return;
    }
    const question = messages.findLast((m) => m.role === 'user');
    if (question)
      void runCommand('assistant.send', {
        conversationId: conversation.id,
        text: question.text,
      });
  };
  const openSettings = (fix: 'model' | 'repo' | undefined) =>
    void runCommand(
      'settings.open',
      fix === 'repo'
        ? { section: 'repositories', row: 'repositories.repos' }
        : { section: 'model', row: 'model.model' },
    );

  // The shown conversation's commands (⌘K and keys), on its newest
  // waiting draft, its newest answer, or the turn in progress.
  const waiting = waitingDraft(messages);
  const lastAnswer = messages.findLast((m) => m.role === 'assistant') ?? null;
  const waitingId = waiting?.id;
  const lastId = lastAnswer?.id;
  useCommandHandler(
    'assistant.applyShownDraft',
    () => waitingId && apply(waitingId),
    !!waitingId,
  );
  useCommandHandler(
    'assistant.editShownDraft',
    () => waitingId && startEdit(waitingId),
    !!waitingId && editing?.id !== waitingId,
  );
  useCommandHandler(
    'assistant.discardShownDraft',
    () => waitingId && discard(waitingId),
    !!waitingId,
  );
  useCommandHandler(
    'assistant.regenerateShown',
    () => lastId && regenerate(lastId),
    !!lastId && !turn,
  );
  // Add as comment: the answer named, else the newest
  // plain answer (no draft, no failure).
  const plainAnswer = (messageId?: string) =>
    messageId
      ? messages.find(
          (m) => m.id === messageId && m.role === 'assistant' && !m.draft,
        )
      : messages.findLast(
          (m) => m.role === 'assistant' && !m.draft && !m.error,
        );
  const newestPlain = plainAnswer();
  useCommandHandler(
    'assistant.addAsComment',
    (params) => {
      const message = plainAnswer(params?.messageId);
      if (message && issueKey)
        void addComment.run({ key: issueKey, body: message.text });
    },
    !!newestPlain && !!issueKey,
  );
  useCommandHandler(
    'assistant.stopShown',
    () => stop(),
    !!turn && !!conversation,
  );

  if (!started) {
    return (
      <ConversationStartPresenter
        title={
          place.subject
            ? `Ask about ${place.subject}`
            : issueKey
              ? `Ask about ${keyInText(issueKey)}`
              : 'Ask about your Jira work'
        }
        detail={
          issueKey
            ? `The Assistant reads this issue${hasRepos ? ' and its code' : ''}, then drafts for you to review. Nothing reaches Jira until you post or save it.`
            : detail?.conversation.scope?.kind === 'rule' ||
                ('scope' in place && place.scope?.kind === 'rule')
              ? 'The Assistant reads this rule and its recent runs. A change comes as a card; nothing is saved until you accept it.'
              : undefined
        }
        box={box}
        starters={starters}
        onStarter={onStarter}
      />
    );
  }

  // A field suggestion's Show: brings the issue's field forward.
  const showFieldOf = (entry: ConversationEntryView) => {
    if (entry.kind !== 'answer' || !entry.draft?.field || !issueKey) return;
    const field = entry.draft.field.target;
    return () =>
      void runCommand('issue.showSuggestion', { key: issueKey, field });
  };

  // An answer's menu: what its footer does, then copying its text.
  const answerMenu = (entry: ConversationEntryView, at?: MenuPoint) => {
    if (entry.kind !== 'answer' || entry.error) return;
    const field = entry.draft?.field;
    const drafting = entry.draft?.state === 'draft';
    const showField = showFieldOf(entry);
    // Keys act on the newest waiting draft and the newest answer: shown
    // only on that one.
    const shownDraft = entry.id === waitingId;
    const key = (id: Parameters<typeof acceleratorFor>[0], on: boolean) =>
      on ? acceleratorFor(id) : undefined;
    setMenuFor(entry.id);
    void openMenu(
      [
        { header: entry.recipe ?? 'Answer' },
        ...(field && drafting && showField
          ? [{ label: `Show in ${field.name}`, run: showField }]
          : []),
        ...(drafting && !field && entry.draft
          ? [
              {
                label: entry.draft.apply,
                accelerator: key('assistant.applyShownDraft', shownDraft),
                run: () => apply(entry.id),
              },
            ]
          : []),
        ...(!entry.draft && issueKey
          ? [
              {
                label: 'Post as comment',
                run: () =>
                  void runCommand('assistant.addAsComment', {
                    messageId: entry.id,
                  }),
              },
            ]
          : []),
        ...(drafting || !entry.draft
          ? [
              {
                label: 'Edit',
                accelerator: key('assistant.editShownDraft', shownDraft),
                run: () => startEdit(entry.id),
              },
            ]
          : []),
        // Like its button: no second turn while one is queued or running.
        turn
          ? {
              label: 'Stop',
              accelerator: key('assistant.stopShown', true),
              run: stop,
            }
          : {
              label: 'Regenerate',
              accelerator: key(
                'assistant.regenerateShown',
                entry.id === lastId,
              ),
              run: () => regenerate(entry.id),
            },
        ...(drafting || !entry.draft
          ? [
              {
                label: 'Discard',
                accelerator: key('assistant.discardShownDraft', shownDraft),
                run: () => discard(entry.id),
              },
            ]
          : entry.draft?.state === 'discarded'
            ? [{ label: 'Restore', run: () => restore(entry.id) }]
            : []),
        { separator: true },
        { label: 'Copy text', run: () => copy(entry.text) },
      ],
      at,
    ).finally(() => setMenuFor(null));
  };

  const all: ConversationEntryView[] = [
    ...entries,
    ...(turn ? [turnEntry(turn, now)] : []),
    ...(stopped ? [stopped] : []),
  ];
  const rows: ThreadRow[] = all.map((entry) => {
    const answer = entry.kind === 'answer' && !entry.error;
    return {
      id: entry.id,
      menu: answer ? (at) => answerMenu(entry, at) : undefined,
      remove: answer ? () => discard(entry.id) : undefined,
      draw: (focused) => (
        <ConversationMessagePresenter
          view={entry}
          focused={focused || menuFor === entry.id}
          page={page}
          sources={
            entry.kind === 'answer'
              ? sourceRow(sourcesView(entry.sources, hasRepos))
              : undefined
          }
          linkFor={linkFor}
          onOpenUrl={openUrl}
          issueRef={issueRef}
          onContextMenu={
            answer
              ? (event) => {
                  event.preventDefault();
                  answerMenu(entry, { x: event.clientX, y: event.clientY });
                }
              : undefined
          }
          onEditQuestion={
            entry.kind === 'user'
              ? () =>
                  void runCommand('assistant.editQuestion', {
                    messageId: entry.id,
                  })
              : undefined
          }
          onRunAgain={
            entry.kind === 'user' && entry.recipeId && !turn
              ? () => runRecipe(entry.recipeId!)
              : undefined
          }
          onCopy={
            entry.kind === 'user' || entry.kind === 'answer'
              ? () => copy(entry.text)
              : undefined
          }
          onPostAsComment={
            issueKey && entry.kind === 'answer'
              ? () =>
                  void runCommand('assistant.addAsComment', {
                    messageId: entry.id,
                  })
              : undefined
          }
          onApply={() => apply(entry.id)}
          onEdit={() => startEdit(entry.id)}
          onRegenerate={turn ? undefined : () => regenerate(entry.id)}
          onDiscard={() => discard(entry.id)}
          onRestore={() => restore(entry.id)}
          onShowField={showFieldOf(entry)}
          onOpenSettings={() =>
            openSettings(entry.kind === 'answer' ? entry.fix : undefined)
          }
          onStop={stop}
          onContinue={
            entry.kind === 'stopped'
              ? () => continueStopped(entry.recipeId)
              : undefined
          }
          repoQuestion={
            entry.kind === 'repoQuestion' &&
            conversation && (
              <RepoQuestionContainer
                conversationId={conversation.id}
                messageId={entry.id}
              />
            )
          }
          handoff={
            entry.kind === 'handoff' &&
            conversation && (
              <ConversationHandoffContainer
                conversationId={conversation.id}
                messageId={entry.id}
                age={entry.age}
              />
            )
          }
          ruleCard={
            entry.kind === 'answer' &&
            conversation &&
            messageOf(entry.id)?.rule && (
              <RuleCardContainer
                conversationId={conversation.id}
                messageId={entry.id}
              />
            )
          }
          calls={
            entry.kind === 'turn' ? (
              <TurnCallsContainer calls={entry.calls} />
            ) : entry.kind === 'answer' && !entry.error ? (
              <TurnCallsContainer
                calls={entry.calls}
                timing={entry.timing}
                folded
              />
            ) : undefined
          }
          editor={
            editing?.id === entry.id && (
              <TextEditPresenter
                editor={
                  <RichTextEditor
                    label="Answer"
                    initial={editing.doc}
                    autoFocus
                    onChange={(doc) => setEditing({ id: entry.id, doc })}
                    onSubmit={saveEdit}
                    onCancel={() => setEditing(null)}
                  />
                }
                saveShortcut={bindingLabel('Mod+Enter', platform)}
                onSave={saveEdit}
                onCancel={() => setEditing(null)}
              />
            )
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
