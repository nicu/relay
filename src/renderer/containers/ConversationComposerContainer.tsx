import { useEffect, useRef, type ReactNode } from 'react';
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
import { useComposerMenus } from '../hooks/useComposerMenus';
import { useComposerSend } from '../hooks/useComposerSend';
import { useMentions } from '../hooks/useMentions';
import { usePlatform } from '../hooks/usePlatform';
import { useStore } from '../hooks/useStore';
import { ConversationComposerPresenter } from '../presenters/ConversationComposerPresenter';
import { ConversationScopeChipsPresenter } from '../presenters/ConversationScopeChipsPresenter';
import { RichTextEditor, type RichTextEditorHandle } from '../primitives';
import type { MenuEntry } from '../hooks/useContextMenu';
import { askLabel } from '../view-models/composer';
import { useNewChatTag } from '../hooks/useNewChatTag';

/**
 * The Assistant's ask box, the same wherever the chat sits (the side
 * panel, the Assistant page's chat and its new chat). Asking sends a
 * follow-up (`assistant.send`); a new chat's first question starts it
 * with its scope (`assistant.startChat`, `startNewChat`), then `onStarted` has
 * its id. `/` (typed, or its button: `assistant.addToQuestion`) opens
 * Skills, People and Issues as submenus, the skills `skills` from where
 * the chat is; `@` mentions someone (the
 * editor's own list, as in a comment); `#` tags an issue (recent and My
 * work's, or any stored one by search): `#KEY` written in the question, and
 * the chat is about what it tags. While a turn is in progress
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
  skills,
  onEscape,
  contextChip,
  ...place
}: ConversationPlace & {
  onStarted?: (conversationId: string) => void;
  /** Focus the box when it mounts (a chat just started from it). */
  autoFocus?: boolean;
  /** The chat's skills as a menu (`useChatSkills`'s `menu`), for `/`. */
  skills?: MenuEntry[];
  /** Esc in the box while no turn runs (the window's chat: close it). */
  onEscape?: () => void;
  /** Over the box: a new chat's context (the floating chat's). */
  contextChip?: ReactNode;
}) {
  const { platform } = usePlatform();
  const turns = useStore('assistant.turns');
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
  const menus = useComposerMenus(editor, skills);
  useNewChatTag(newChat, editor);
  const box = useComposerEditor({
    owner,
    editor,
    onHash: () => void menus.openIssues(),
    onSlash: () =>
      void runCommand('assistant.addToQuestion', { atCaret: true }),
  });
  useCommandHandler('assistant.addToQuestion', (params) =>
    menus.openAdd(params?.atCaret),
  );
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
    if (!place.detail) sentNew.current = true;
    send(text);
  };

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

  return (
    <ConversationComposerPresenter
      shortcut={bindingLabel('Enter', platform)}
      stopShortcut={bindingLabel('Escape', platform)}
      empty={box.empty}
      context={contextChip}
      chips={
        <ConversationScopeChipsPresenter
          add={{
            onClick: () =>
              void runCommand('assistant.addToQuestion', undefined),
            buttonRef: menus.addButton.ref,
            open: menus.addButton.open,
          }}
        />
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
          placeholder={askPlaceholder(place)}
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
