import { useEffect, useRef } from 'react';
import type { ChatPrefill } from '../../shared/assistant-chat';
import {
  askPlaceholder,
  composerOwner,
  conversationTurn,
  isNewChat,
  questionToEdit,
  type ConversationPlace,
} from '../../shared/conversation-place';
import { bindingLabel } from '../../shared/keymap';
import { adfToEditor } from '../../shared/rich-text';
import { runCommand, useCommandHandler } from '../hooks/useCommands';
import { useComposerEditor } from '../hooks/useComposerEditor';
import { useComposerIssues } from '../hooks/useComposerIssues';
import { useComposerSend } from '../hooks/useComposerSend';
import { useMentions } from '../hooks/useMentions';
import { usePlatform } from '../hooks/usePlatform';
import { useStore } from '../hooks/useStore';
import { ConversationComposerPresenter } from '../presenters/ConversationComposerPresenter';
import { ConversationScopeChipsPresenter } from '../presenters/ConversationScopeChipsPresenter';
import { RichTextEditor, type RichTextEditorHandle } from '../primitives';
import { askLabel, COMPOSER_HINT, pickedAbout } from '../view-models/composer';

/**
 * The Assistant's ask box, the same wherever the chat sits (the side
 * panel, the Assistant page's chat and its new chat). Asking sends a
 * follow-up (`assistant.send`); an issue's first question starts its
 * conversation, and a new chat's starts a general one with its scope
 * (`assistant.startConversation`, `startNewChat`), then `onStarted` has
 * its id. `/` alone opens the chat's recipes (`assistant.recipes`, handled
 * by `useAssistantRecipes` where the chat is); `@` mentions someone (the
 * editor's own list, as in a comment); `#` an issue (recent and My
 * work's, or any stored one by search): its key written in the question,
 * or, in a new chat, what the chat is about (its `ScopeChip` in the row,
 * and `Uses linked repositories when needed`). While a turn is in progress
 * its Ask is `Stop · Esc` (`assistant.stop`). Ask's ⌄ sends to an outside
 * AI app instead (preference `composerSendTo`): what's written and the
 * chat's subject go there through `agents.open`, and nothing is added to
 * the chat (docs/open-in-apps.md). Handles
 * `assistant.editQuestion`: a question's words back in the box. What's
 * typed is kept per conversation while it's shown.
 */
export function ConversationComposerContainer({
  onStarted,
  autoFocus,
  contextChip,
  onEscape,
  prefill,
  onPrefilled,
  ...place
}: ConversationPlace & {
  onStarted?: (conversationId: string) => void;
  /** Focus the box when it mounts (a chat just started from it). */
  autoFocus?: boolean;
  /** The window's chat: `+ Context`, which mentions an issue as `#` does. */
  contextChip?: boolean;
  /** Esc in the box while no turn runs (the window's chat: close it). */
  onEscape?: () => void;
  /** An issue to tag in the box (✦, `assistant.chatAbout`); `onPrefilled` once it is. */
  prefill?: ChatPrefill | null;
  onPrefilled?: () => void;
}) {
  const { platform } = usePlatform();
  const turns = useStore('assistant.turns');
  const hasRepos = (useStore('app.preferences')?.repositories.length ?? 0) > 0;
  // A chat in view: have the model loaded before the question comes.
  useEffect(() => {
    void runCommand('assistant.warmUp', undefined);
  }, []);
  const mentions = useMentions();
  const newChat = isNewChat(place);
  const stoppable = !!conversationTurn(turns, place) && !!place.detail;
  const owner = composerOwner(place);
  // The box stays the same element as the chat its question made arrives
  // (a new chat's id), so focus and the caret don't drop on the way.
  const boxKey = useRef(owner);
  const sentNew = useRef(false);
  if (boxKey.current !== owner) {
    if (!sentNew.current) boxKey.current = owner;
    sentNew.current = false;
  }
  const editor = useRef<RichTextEditorHandle>(null);
  const issues = useComposerIssues(editor, newChat);
  const box = useComposerEditor({ owner, editor, onHash: issues.open });
  const { send, stop, sendToApp, menuOpen, pickSendTo } = useComposerSend(
    place,
    onStarted,
  );
  const ask = () => {
    if (box.empty) return;
    const { text } = box;
    box.clear();
    // A general chat not made yet: its first question makes it, under this
    // same box (an issue's keeps its key, so its box stays anyway).
    if (!place.detail && !place.issueKey) sentNew.current = true;
    send(text);
  };

  // ✦: the issue tagged, once, as the box shows.
  useEffect(() => {
    if (!prefill) return;
    box.tag(prefill.key, prefill.replace);
    onPrefilled?.();
    // Once per request, with the box as it is then.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prefill]);

  // Edit on a question: its words back here, to change and ask again.
  const messages = place.detail?.messages ?? [];
  useCommandHandler(
    'assistant.editQuestion',
    (params) => {
      const question = questionToEdit(messages, params?.messageId);
      if (question) box.write(question.text);
    },
    !!questionToEdit(messages),
  );

  const picked = pickedAbout(issues.about);
  return (
    <ConversationComposerPresenter
      shortcut={bindingLabel('Enter', platform)}
      empty={box.empty}
      hint={COMPOSER_HINT}
      chips={
        newChat ? (
          <ConversationScopeChipsPresenter
            picked={picked}
            hasRepos={hasRepos}
            onClear={() => issues.pickAbout({ kind: 'myWork' })}
          />
        ) : (
          contextChip && (
            <ConversationScopeChipsPresenter
              hasRepos={false}
              onContext={issues.open}
            />
          )
        )
      }
      onAsk={ask}
      sendTo={{
        label: askLabel(sendToApp),
        outside: !!sendToApp,
        menuOpen,
        onMenu: pickSendTo,
      }}
      onStop={stoppable ? stop : undefined}
      editor={
        <RichTextEditor
          key={boxKey.current}
          label="Ask the Assistant"
          variant="composer"
          initial={box.draft ?? adfToEditor(null)}
          placeholder={askPlaceholder(place, picked)}
          // A new chat is opened to ask something.
          autoFocus={newChat || autoFocus}
          editorRef={editor}
          {...mentions}
          onChange={box.onChange}
          onSubmit={ask}
          submitOnEnter
          // Esc stops the Assistant while it writes (`Stop · Esc`).
          onCancel={stoppable ? stop : onEscape}
        />
      }
    />
  );
}
