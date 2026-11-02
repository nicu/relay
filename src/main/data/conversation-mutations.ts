// Conversation mutations, by registry name: local only, undoable by
// snapshotting the rows they touch (a deleted conversation comes back with
// its messages). Deleting stops a conversation's turn: the runner hears
// `onConversationsRemoved`. See docs/assistant.md › Conversations.

import type { MutationName, MutationParams } from '../../shared/data/mutations';
import type { ConversationMessage } from '../../shared/conversations';
import {
  createConversationsRepository,
  type ConversationsRepository,
} from '../db/conversations';
import type { Database } from '../db/database';
import type { MutationImpl } from './mutations';
import type { UndoPlan } from './undo';
import { isEqual } from '../../shared/equal';

type ConversationMutationName = Extract<
  MutationName,
  `conversation${string}` | `message${string}`
>;

export type ConversationMutations = {
  [M in ConversationMutationName]: MutationImpl<MutationParams<M>>;
};

/** A plan's `run`: the same write without undo. */
const runPlan = (plan: UndoPlan | null) => {
  if (!plan) return;
  plan.capture();
  plan.apply();
};

/** `PAY-12` or the conversation's title, for undo labels. */
const nameOf = (
  repo: ConversationsRepository,
  ids: string[],
): string | null => {
  if (ids.length !== 1) return `${ids.length} conversations`;
  const conversation = repo.get(ids[0]);
  if (!conversation) return null;
  return conversation.issueKey
    ? `the ${conversation.issueKey} conversation`
    : `“${conversation.title}”`;
};

export function createConversationMutations(deps: {
  db: Database;
  now?: () => number;
}): ConversationMutations {
  const repo = createConversationsRepository(deps.db);
  const now = deps.now ?? Date.now;

  /** A plan that changes one message, restoring it as it was on undo. */
  const messagePlan = (
    id: string,
    label: string,
    done: string,
    change: (message: ConversationMessage) => ConversationMessage | null,
  ): UndoPlan | null => {
    const message = repo.message(id);
    const next = message ? change(message) : null;
    if (!message || !next) return null;
    return {
      label,
      done,
      capture: () => {
        const before = repo.message(id);
        return () => {
          if (before && repo.get(before.conversationId)) {
            repo.saveMessage(before);
          }
        };
      },
      apply: () => {
        if (repo.message(id)) repo.saveMessage(next);
      },
    };
  };

  const plans = {
    conversationUpdate: (
      params: MutationParams<'conversationUpdate'>,
    ): UndoPlan | null => {
      const conversation = repo.get(params.id);
      if (!conversation) return null;
      const title = params.title?.trim();
      const next = {
        ...conversation,
        ...(title ? { title } : {}),
        ...(params.repos !== undefined ? { repos: params.repos } : {}),
        ...(params.context !== undefined ? { context: params.context } : {}),
      };
      if (isEqual(next, conversation)) return null;
      const what =
        params.title !== undefined
          ? 'Rename'
          : params.repos !== undefined
            ? 'Change repositories of'
            : 'Change context of';
      const name = nameOf(repo, [params.id]) ?? 'conversation';
      const past =
        what === 'Rename'
          ? 'Renamed'
          : what === 'Change repositories of'
            ? 'Changed repositories of'
            : 'Changed context of';
      return {
        label: `${what} ${name}`,
        done: `${past} ${name}`,
        capture: () => {
          const before = repo.get(params.id);
          return () => {
            if (before) repo.save(before);
          };
        },
        apply: () => {
          if (repo.get(params.id)) repo.save({ ...next, updatedAt: now() });
        },
      };
    },
    conversationDelete: ({
      ids,
      reopen,
    }: MutationParams<'conversationDelete'>): UndoPlan | null => {
      const present = ids.filter((id) => repo.get(id));
      if (present.length === 0) return null;
      const name = nameOf(repo, present) ?? 'conversation';
      return {
        label: `Delete ${name}`,
        done: `Deleted ${name}`,
        // Back, the chat it was on opens again.
        afterUndo:
          reopen && present.includes(reopen)
            ? { id: 'assistant.openConversation', params: { id: reopen } }
            : undefined,
        capture: () => {
          const snapshots = repo.snapshot(present);
          return () => repo.restore(snapshots);
        },
        apply: () => repo.remove(present),
      };
    },
    messageDraftEdit: ({
      id,
      text,
    }: MutationParams<'messageDraftEdit'>): UndoPlan | null =>
      messagePlan(id, 'Edit draft', 'Edited draft', (message) =>
        message.draft
          ? message.draft.state === 'draft' && message.draft.text !== text
            ? { ...message, draft: { ...message.draft, text } }
            : null
          : // A plain answer: its own text.
            message.role === 'assistant' &&
              !message.error &&
              message.text !== text
            ? { ...message, text }
            : null,
      ),
    messageDelete: ({
      id,
    }: MutationParams<'messageDelete'>): UndoPlan | null => {
      const message = repo.message(id);
      if (!message || message.role !== 'assistant') return null;
      const conversationId = message.conversationId;
      return {
        label: 'Discard answer',
        done: 'Discarded answer',
        // The conversation as it was, put back whole on undo.
        capture: () => {
          const before = repo.snapshot([conversationId]);
          return () => repo.restore(before);
        },
        apply: () =>
          repo.restore(
            repo.snapshot([conversationId]).map((snapshot) => ({
              ...snapshot,
              messages: snapshot.messages.filter(
                (entry) => entry.message.id !== id,
              ),
            })),
          ),
      };
    },
    messageDraftState: ({
      id,
      state,
    }: MutationParams<'messageDraftState'>): UndoPlan | null =>
      messagePlan(
        id,
        state === 'discarded' ? 'Discard draft' : 'Restore draft',
        state === 'discarded' ? 'Discarded draft' : 'Restored draft',
        (message) =>
          // Only draft ⇄ discarded: an applied draft goes back only through
          // undo of its apply, never by restoring it here.
          message.draft &&
          ((state === 'draft' && message.draft.state === 'discarded') ||
            (state === 'discarded' && message.draft.state === 'draft'))
            ? { ...message, draft: { ...message.draft, state } }
            : null,
      ),
    messageRuleState: ({
      id,
      state,
    }: MutationParams<'messageRuleState'>): UndoPlan | null =>
      messagePlan(
        id,
        state === 'dismissed' ? 'Dismiss rule' : 'Restore rule',
        state === 'dismissed' ? 'Dismissed rule' : 'Restored rule',
        (message) =>
          message.rule && message.rule.state !== state
            ? { ...message, rule: { ...message.rule, state } }
            : null,
      ),
  };

  return {
    conversationUpdate: {
      run: (params) => runPlan(plans.conversationUpdate(params)),
      undoable: plans.conversationUpdate,
    },
    conversationDelete: {
      run: (params) => runPlan(plans.conversationDelete(params)),
      undoable: plans.conversationDelete,
    },
    messageDraftEdit: {
      run: (params) => runPlan(plans.messageDraftEdit(params)),
      undoable: plans.messageDraftEdit,
    },
    messageDraftState: {
      run: (params) => runPlan(plans.messageDraftState(params)),
      undoable: plans.messageDraftState,
    },
    messageDelete: {
      run: (params) => runPlan(plans.messageDelete(params)),
      undoable: plans.messageDelete,
    },
    messageRuleState: {
      run: (params) => runPlan(plans.messageRuleState(params)),
      undoable: plans.messageRuleState,
    },
  };
}
