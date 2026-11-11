import type { MouseEvent } from 'react';
import type { RichNode } from '../../shared/rich-text';
import { useDiagramCodeBlocks } from '../hooks/useDiagramCodeBlocks';
import { ConversationMessagePresenter } from '../presenters/ConversationMessagePresenter';
import type { IssueRefView } from '../presenters/IssueKeyPresenter';
import { TextEditPresenter } from '../presenters/TextEditPresenter';
import { RichTextEditor, type IssueLinkActions } from '../primitives';
import type { ConversationEntryView } from '../view-models/conversationEntries';
import type { MessageShape } from '../view-models/conversationMessage';
import { ConversationHandoffContainer } from './ConversationHandoffContainer';
import { RepoQuestionContainer } from './RepoQuestionContainer';
import { RuleCardContainer } from './RuleCardContainer';
import { TargetQuestionContainer } from './TargetQuestionContainer';
import { TurnCallsContainer } from './TurnCallsContainer';

/** The rows a container of their own draws, held in the message. */
const HELD_KINDS = new Set<ConversationEntryView['kind']>([
  'repoQuestion',
  'targetQuestion',
  'handoff',
]);

/** A held row: a question (which repository, which issue) or a handoff. */
function HeldEntry({
  entry,
  conversationId,
}: {
  entry: ConversationEntryView;
  conversationId: string;
}) {
  switch (entry.kind) {
    case 'repoQuestion':
      return (
        <RepoQuestionContainer
          conversationId={conversationId}
          messageId={entry.id}
        />
      );
    case 'targetQuestion':
      return (
        <TargetQuestionContainer
          conversationId={conversationId}
          messageId={entry.id}
        />
      );
    case 'handoff':
      return (
        <ConversationHandoffContainer
          conversationId={conversationId}
          messageId={entry.id}
          age={entry.age}
        />
      );
    default:
      return null;
  }
}

/** One row of a thread: its message, and the containers it holds. */

export function ConversationEntryContainer({
  entry,
  shape,
  conversationId,
  hasRule,
  focused,
  page,
  linkFor,
  onOpenUrl,
  issueRef,
  onContextMenu,
  edit,
}: {
  entry: ConversationEntryView;
  shape: MessageShape;
  /** The chat, once it exists. */
  conversationId: string | undefined;
  /** The answer carries a proposed rule. */
  hasRule: boolean;
  focused: boolean;
  page?: boolean;
  linkFor: (key: string) => IssueLinkActions & { href: string };
  onOpenUrl: (url: string) => void;
  issueRef: (key: string) => IssueRefView | undefined;
  onContextMenu?: (event: MouseEvent<HTMLElement>) => void;
  /** This answer is being edited in place. */
  edit?: {
    doc: RichNode;
    saveShortcut: string;
    onChange: (doc: RichNode) => void;
    onSave: () => void;
    onCancel: () => void;
  };
}) {
  const held =
    conversationId && HELD_KINDS.has(entry.kind) ? (
      <HeldEntry entry={entry} conversationId={conversationId} />
    ) : undefined;
  const renderCodeBlock = useDiagramCodeBlocks();
  return (
    <ConversationMessagePresenter
      renderCodeBlock={renderCodeBlock}
      shape={shape}
      focused={focused}
      page={page}
      linkFor={linkFor}
      onOpenUrl={onOpenUrl}
      issueRef={issueRef}
      onContextMenu={onContextMenu}
      held={held}
      ruleCard={
        entry.kind === 'answer' &&
        conversationId &&
        hasRule && (
          <RuleCardContainer
            conversationId={conversationId}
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
        edit && (
          <TextEditPresenter
            editor={
              <RichTextEditor
                label="Answer"
                initial={edit.doc}
                autoFocus
                onChange={edit.onChange}
                onSubmit={edit.onSave}
                onCancel={edit.onCancel}
              />
            }
            saveShortcut={edit.saveShortcut}
            onSave={edit.onSave}
            onCancel={edit.onCancel}
          />
        )
      }
    />
  );
}
