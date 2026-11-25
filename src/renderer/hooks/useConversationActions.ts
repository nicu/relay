import { useState } from 'react';
// Until `adfMarkdown` moves to shared (contract request): pure, no Jira calls.
import { adfMarkdown } from '../../shared/adf';
import type {
  Conversation,
  ConversationMessage,
} from '../../shared/conversations';
import { markdownAdf } from '../../shared/markdown-adf';
import {
  adfToEditor,
  editorToAdf,
  type RichNode,
} from '../../shared/rich-text';
import { useMutation } from '../data/useMutation';
import type { ConversationActions } from '../view-models/conversationMessage';
import { runCommand } from './useCommands';

/**
 * What a chat's rows do: each action is a command or an undoable mutation.
 * `edit` is the answer being edited in place (`messageDraftEdit`): its id
 * and the text so far.
 */
export function useConversationActions({
  conversation,
  issueKey,
  messages,
}: {
  conversation: Conversation | undefined;
  issueKey: string | undefined;
  messages: ConversationMessage[];
}) {
  const editDraft = useMutation('messageDraftEdit');
  const draftState = useMutation('messageDraftState');
  const deleteMessage = useMutation('messageDelete');
  const [editing, setEditing] = useState<{ id: string; doc: RichNode } | null>(
    null,
  );
  const messageOf = (id: string) => messages.find((m) => m.id === id);

  const actions: ConversationActions = {
    apply: (id) =>
      void runCommand('assistant.applyReplyDraft', { messageId: id }),
    regenerate: (id) =>
      void runCommand('assistant.regenerate', { messageId: id }),
    discard: (id) => {
      if (messageOf(id)?.draft) void draftState.run({ id, state: 'discarded' });
      else void deleteMessage.run({ id });
    },
    restore: (id) => void draftState.run({ id, state: 'draft' }),
    startEdit: (id) => {
      const message = messageOf(id);
      const text = message?.draft?.text ?? message?.text ?? '';
      setEditing({ id, doc: adfToEditor(markdownAdf(text)) });
    },
    postAsComment: (id) =>
      void runCommand('assistant.postAnswer', { messageId: id }),
    editQuestion: (id) =>
      void runCommand('assistant.editQuestion', { messageId: id }),
    showField: (field) => {
      if (issueKey) {
        void runCommand('issues.showSuggestion', { key: issueKey, field });
      }
    },
    copy: (text) => void runCommand('app.copyText', { text }),
    // In this conversation (an issue's is made on its first run).
    runSkill: (skillId) =>
      void runCommand('assistant.runSkill', {
        skillId,
        ...(conversation ? { conversationId: conversation.id } : { issueKey }),
      }),
    continueStopped: (skillId) => {
      if (!conversation) return;
      if (skillId) {
        void runCommand('assistant.runSkill', {
          skillId,
          conversationId: conversation.id,
        });
        return;
      }
      const question = messages.findLast((m) => m.role === 'user');
      if (question) {
        void runCommand('assistant.send', {
          conversationId: conversation.id,
          text: question.text,
        });
      }
    },
    stop: () => {
      if (conversation) {
        void runCommand('assistant.stop', { conversationId: conversation.id });
      }
    },
    openSettings: (fix) =>
      void runCommand(
        'settings.open',
        fix === 'repo'
          ? { section: 'repositories', row: 'repositories.repos' }
          : { section: 'model', row: 'model.model' },
      ),
  };

  const edit = {
    editing,
    change: (id: string, doc: RichNode) => setEditing({ id, doc }),
    cancel: () => setEditing(null),
    save: () => {
      if (!editing) return;
      const text = adfMarkdown(editorToAdf(editing.doc));
      setEditing(null);
      void editDraft.run({ id: editing.id, text });
    },
  };

  return { actions, edit };
}
