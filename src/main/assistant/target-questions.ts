// "Which issue is this for?" (docs/assistant.md › Tags): what each answer
// does to the chat, its message and the turn the question holds. Built as
// the repository question is (repo-questions.ts).

import {
  loneTag,
  tagsIn,
  targetQuestionText,
  type ConversationMessage,
  type TargetQuestion,
} from '../../shared/conversations';
import type { ConversationsRepository } from '../db/conversations';
import type { ChatLog } from './chat-log';
import { findRecipe, type TurnQueries } from './turn-request';
import type { TurnRunner } from './turn-runner';
import type { TurnStore } from './turn-store';

export type TargetQuestions = ReturnType<typeof createTargetQuestions>;

/** Still asking: not answered, not dropped. */
const isOpen = (question: TargetQuestion | undefined) =>
  !!question && !question.answer && !question.dropped;

export function createTargetQuestions(deps: {
  repo: ConversationsRepository;
  queries: TurnQueries;
  chats: ChatLog;
  turns: TurnStore;
  runner: TurnRunner;
}) {
  const { repo, queries, chats, turns, runner } = deps;

  const findQuestion = (messageId: string) => {
    const message = repo.message(messageId);
    const question = message?.targetQuestion;
    if (!message || !question) throw new Error('That question was deleted.');
    const conversation = repo.get(message.conversationId);
    if (!conversation) throw new Error('That conversation was deleted.');
    return { message, question, conversation };
  };

  const saveQuestion = (
    message: ConversationMessage,
    question: TargetQuestion,
  ) =>
    repo.saveMessage({
      ...message,
      text: targetQuestionText(question),
      targetQuestion: question,
    });

  /**
   * Answers a question: `key` becomes the chat's target (tagged too), the
   * message shows it, and the turn it held runs again (unless it was
   * stopped meanwhile). Returns that turn's id when it runs.
   */
  const answer = (messageId: string, picked: string): string | undefined => {
    const key = tagsIn(picked.trim().toUpperCase())[0];
    if (!key) throw new Error('Pick an issue, as #PAY-12.');
    const { message, question, conversation } = findQuestion(messageId);
    const { paused, ...rest } = question;
    const aimed = chats.aim(conversation, key);
    saveQuestion(message, {
      ...rest,
      answer: key,
      answeredAt: Date.now(),
    });
    chats.chatsChanged();
    if (!paused) return undefined;
    const state = turns.get(paused.turnId)?.state;
    const request = repo.message(paused.requestId);
    // Stopped while it waited, or its request deleted: nothing runs.
    if ((state !== undefined && state !== 'waiting') || !request) {
      return undefined;
    }
    return runner.enqueue({
      conversation: aimed,
      request,
      recipe: findRecipe(queries, request.recipeId),
      origin: { kind: 'app' },
      regenerate: paused.regenerate,
      target: paused.target,
      reuseId: paused.turnId,
    });
  };

  /** The chat's newest question still asking, if any. */
  const openQuestion = (conversationId: string) =>
    repo
      .messages(conversationId)
      .findLast((m) => isOpen(m.targetQuestion) && !!m.targetQuestion?.paused);

  /**
   * The user's message is one `#tag` alone, while a question asks: it
   * answers it. Returns the turn that runs now, or null when the message
   * is a turn of its own.
   */
  const answerWithMessage = (
    conversationId: string,
    request: ConversationMessage,
  ): string | null => {
    const key = loneTag(request.text);
    const asking = key ? openQuestion(conversationId) : undefined;
    if (!key || !asking) return null;
    return answer(asking.id, key) ?? null;
  };

  /**
   * Something else was asked: the questions holding a turn stop asking and
   * their turns don't run (the next recipe asks again). One opened again
   * by Change holds none, and waits for its pick.
   */
  const dropOpen = (conversationId: string) => {
    for (const message of repo.messages(conversationId)) {
      const question = message.targetQuestion;
      if (!question?.paused || !isOpen(question)) continue;
      const { paused, ...rest } = question;
      saveQuestion(message, { ...rest, dropped: true });
      if (paused && turns.get(paused.turnId)?.state === 'waiting') {
        turns.update(paused.turnId, (t) => ({
          ...t,
          state: 'cancelled',
          endedAt: Date.now(),
        }));
      }
    }
  };

  /** Asks again, with the chat's tags now; the pick applies from the next turn. */
  const reopen = (messageId: string) => {
    const { message, question, conversation } = findQuestion(messageId);
    if (!question.answer) return;
    saveQuestion(message, { candidates: conversation.tags });
    chats.chatsChanged();
  };

  return { answer, answerWithMessage, dropOpen, reopen };
}
