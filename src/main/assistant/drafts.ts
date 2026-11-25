// What leaves a conversation for Jira: a draft applied, or a plain answer
// posted as a comment. Both go through the same mutations as a hand edit.

import { answerComment } from '../../shared/conversation-place';
import type { CommandParams } from '../../shared/commands';
import {
  chatTarget,
  type ConversationMessage,
  type MessageDraft,
} from '../../shared/conversations';
import { mutationTopics } from '../../shared/data/mutations';
import { topics, type Topic } from '../../shared/data/topics';
import { markdownAdf } from '../../shared/markdown-adf';
import { adfToEditor, editorToAdf } from '../../shared/rich-text';
import {
  createWrite,
  type Mutations,
  type RecordUndo,
} from '../data/mutations';
import type { UndoPlan } from '../data/undo';
import type { ConversationsRepository } from '../db/conversations';

/** A draft's write, undoable or not, and what it touches. */
interface DraftWrite {
  plan: UndoPlan | null | undefined;
  run: () => void;
  touched: Topic[];
}

/** How the undo stack names a draft's write. */
function draftUndoLabels(target: MessageDraft['target'], key: string) {
  const where =
    target.kind === 'comment'
      ? `comment on ${key}`
      : target.kind === 'field'
        ? `${target.fieldName} of ${key}`
        : `description of ${key}`;
  const verb = target.kind === 'comment' ? 'Post' : 'Save';
  return {
    label: `${verb} Assistant draft as ${where}`,
    done: `${verb === 'Post' ? 'Posted' : 'Saved'} ${where}`,
  };
}

export function createDrafts(deps: {
  repo: ConversationsRepository;
  mutations: Mutations;
  record: RecordUndo;
  changed: (topics: Topic[]) => void;
}) {
  const { repo, mutations } = deps;
  const write = createWrite(mutations, deps.record, deps.changed);

  /** The mutation a draft's target writes through. */
  const draftWrite = (
    target: MessageDraft['target'],
    key: string,
    adf: ReturnType<typeof editorToAdf>,
    undoable: boolean,
  ): DraftWrite => {
    switch (target.kind) {
      case 'comment': {
        const params = { key, body: adf };
        const mutation = mutations.issueCommentAdd;
        return {
          touched: mutationTopics('issueCommentAdd', params),
          plan: undoable ? mutation.undoable?.(params) : null,
          run: () => mutation.run(params),
        };
      }
      case 'description':
      case 'field': {
        const params = {
          key,
          field:
            target.kind === 'field' ? target.fieldId : ('description' as const),
          value: adf,
        };
        const mutation = mutations.issueSetField;
        return {
          touched: mutationTopics('issueSetField', params),
          plan: undoable ? mutation.undoable?.(params) : null,
          run: () => mutation.run(params),
        };
      }
      default:
        throw new Error('A note has nowhere to go.');
    }
  };

  /**
   * The write and the draft's new state are one undo step, so undoing the
   * post takes the comment (or the field) back and the draft returns.
   */
  const recordApply = (
    plan: UndoPlan,
    applied: ConversationMessage,
    labels: { label: string; done: string },
    touched: Topic[],
  ) =>
    deps.record(
      {
        ...labels,
        capture: () => {
          const revertWrite = plan.capture();
          const before = repo.message(applied.id);
          return () => {
            revertWrite();
            if (before && repo.get(before.conversationId)) {
              repo.saveMessage(before);
            }
          };
        },
        apply: () => {
          plan.apply();
          if (repo.message(applied.id)) repo.saveMessage(applied);
        },
      },
      touched,
    );

  /** `undoable`: the user's own action, from a window. */
  const apply = (
    { messageId, text }: CommandParams<'assistant.applyReplyDraft'>,
    undoable: boolean,
  ) => {
    const message = repo.message(messageId);
    const draft = message?.draft;
    // Already applied or discarded (two views asked at once).
    if (!message || !draft || draft.state !== 'draft') return;
    // A draft goes to the issue its turn was for.
    const key = draft.issueKey;
    if (!key) throw new Error('This draft has no issue to post to.');
    const body = (text ?? draft.text).trim();
    if (!body) throw new Error('The draft is empty.');
    // Converted as the composer converts its text, then sent the same way.
    const adf = editorToAdf(adfToEditor(markdownAdf(body)));
    const applied: ConversationMessage = {
      ...message,
      draft: {
        ...draft,
        text: text ?? draft.text,
        state: draft.target.kind === 'comment' ? 'posted' : 'saved',
        appliedAt: Date.now(),
      },
    };

    const { plan, run, touched } = draftWrite(draft.target, key, adf, undoable);
    const all = [...touched, topics.conversations()];
    if (plan) {
      recordApply(plan, applied, draftUndoLabels(draft.target, key), all);
    } else {
      run();
      repo.saveMessage(applied);
    }
    deps.changed(all);
  };

  /**
   * A plain answer as a comment, as it stands (a draft has its own way), on
   * the chat's one issue (its only tag, or the one picked).
   */
  const postAnswer = (messageId: string, undoable: boolean) => {
    const message = repo.message(messageId);
    const conversation = message && repo.get(message.conversationId);
    const key = conversation ? chatTarget(conversation) : null;
    if (message && !key) {
      throw new Error(
        'Tag the issue to post to with # first (the chat names several, or none).',
      );
    }
    const comment = answerComment(message, key ?? undefined);
    if (comment) write('issueCommentAdd', comment, { record: undoable });
  };

  return { apply, postAnswer };
}
