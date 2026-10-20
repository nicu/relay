import { useRef, useState } from 'react';
import { bindingLabel } from '../../shared/keymap';
import {
  adfToEditor,
  editorToAdf,
  isEmptyAdf,
  type RichNode,
} from '../../shared/rich-text';
// Until `adfMarkdown` moves to shared (contract request): pure, no Jira calls.
import { adfMarkdown } from '../../shared/adf';
import { runCommand } from '../hooks/useCommands';
import { usePlatform } from '../hooks/usePlatform';
import { useStore } from '../hooks/useStore';
import { ConversationComposerPresenter } from '../presenters/ConversationComposerPresenter';
import { RichTextEditor, type RichTextEditorHandle } from '../primitives';
import {
  conversationTurn,
  type ConversationPlace,
} from './ConversationContainer';

/**
 * The box under a conversation: a follow-up in plain words
 * (`assistant.send`; an issue's first one starts its conversation,
 * `assistant.startConversation`), and Stop while a turn is in progress.
 * What's typed is kept per conversation while it's shown.
 */
export function ConversationComposerContainer(place: ConversationPlace) {
  const { platform } = usePlatform();
  const turn = conversationTurn(useStore('assistant.turns'), place);
  const id = place.detail?.conversation.id;
  // An issue's box stays the same once its conversation starts.
  const owner = place.issueKey ?? id ?? '';
  const [draft, setDraft] = useState<{ owner: string; doc: RichNode } | null>(
    null,
  );
  const editor = useRef<RichTextEditorHandle>(null);
  const adf = draft?.owner === owner ? editorToAdf(draft.doc) : null;
  const empty = !adf || isEmptyAdf(adf);

  const ask = () => {
    if (!adf || empty) return;
    const text = adfMarkdown(adf);
    setDraft(null);
    editor.current?.setContent(adfToEditor(null));
    if (id) void runCommand('assistant.send', { conversationId: id, text });
    else if (place.issueKey) {
      void runCommand('assistant.startConversation', {
        issueKey: place.issueKey,
        text,
      });
    }
  };

  return (
    <ConversationComposerPresenter
      shortcut={bindingLabel('Mod+Enter', platform)}
      empty={empty}
      onAsk={ask}
      onStop={
        turn && id
          ? () => void runCommand('assistant.stop', { conversationId: id })
          : undefined
      }
      editor={
        <RichTextEditor
          key={owner}
          label="Ask the Assistant"
          variant="composer"
          initial={draft?.owner === owner ? draft.doc : adfToEditor(null)}
          placeholder={
            place.issueKey ? `Ask about ${place.issueKey}…` : 'Ask a follow-up…'
          }
          editorRef={editor}
          onChange={(doc) => setDraft({ owner, doc })}
          onSubmit={ask}
        />
      }
    />
  );
}
