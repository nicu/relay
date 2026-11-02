// Repository questions (docs/assistant.md › Repositories): what each answer
// does to the chat, its message and the turn the question holds.

import type { RepoChoice } from '../../shared/assistant';
import type { RepoAnswer } from '../../shared/conversations';
import type { Preferences } from '../../shared/settings';
import type { ConversationsRepository } from '../db/conversations';
import type { ChatLog } from './chat-log';
import { lastPick } from './chat-project';
import { questionCandidates } from './repo-candidates';
import { findRecipe, type TurnQueries } from './turn-request';
import type { TurnRunner } from './turn-runner';
import type { TurnStore } from './turn-store';

export function createRepoQuestions(deps: {
  repo: ConversationsRepository;
  queries: TurnQueries;
  chats: ChatLog;
  turns: TurnStore;
  runner: TurnRunner;
  prefs: () => Preferences;
  /** Saves preference `projectRepos`. */
  setProjectRepos: (value: Preferences['projectRepos']) => Promise<unknown>;
  /** Links a folder the user picks; nothing when they cancel. */
  linkRepository: () => Promise<{ id: string } | null | undefined>;
}) {
  const { repo, queries, chats, turns, runner } = deps;

  const findQuestion = (messageId: string) => {
    const message = repo.message(messageId);
    const question = message?.repoQuestion;
    if (!message || !question) throw new Error('That question was deleted.');
    const conversation = repo.get(message.conversationId);
    if (!conversation) throw new Error('That conversation was deleted.');
    return { message, question, conversation };
  };

  /**
   * Answers a question: the conversation reads `repos` from now on, the
   * message shows the answer, and the turn it held runs again (unless it
   * was stopped meanwhile).
   */
  const settle = (messageId: string, answer: RepoAnswer, repos: RepoChoice) => {
    const { message, question, conversation } = findQuestion(messageId);
    const { paused, ...rest } = question;
    const next = { ...conversation, repos, updatedAt: Date.now() };
    repo.save(next);
    repo.saveMessage({
      ...message,
      repoQuestion: { ...rest, answer, answeredAt: Date.now() },
    });
    chats.chatsChanged();
    if (!paused) return;
    const state = turns.get(paused.turnId)?.state;
    const request = repo.message(paused.requestId);
    // Stopped while it waited, or its question deleted: nothing runs.
    if ((state !== undefined && state !== 'waiting') || !request) return;
    runner.enqueue({
      conversation: next,
      request,
      recipe: findRecipe(queries, request.recipeId),
      origin: { kind: 'app' },
      regenerate: paused.regenerate,
      target: paused.target,
      reuseId: paused.turnId,
    });
  };

  /**
   * Reads `repoIds` (or `all`) in the question's conversation, and makes
   * the pick its project's default for the next question.
   */
  const answerRepos = async (messageId: string, repoIds: string[] | 'all') => {
    const { question } = findQuestion(messageId);
    const prefs = deps.prefs();
    const ids =
      repoIds === 'all'
        ? 'all'
        : [...new Set(repoIds)].filter((id) =>
            prefs.repositories.some((r) => r.id === id),
          );
    if (ids !== 'all' && ids.length === 0)
      throw new Error('Pick a repository first.');
    await deps.setProjectRepos({
      ...prefs.projectRepos,
      [question.projectKey]: ids === 'all' ? ['all'] : ids,
    });
    settle(
      messageId,
      ids === 'all' ? { kind: 'all' } : { kind: 'repos', repoIds: ids },
      ids,
    );
  };

  const answerWithoutCode = (messageId: string) =>
    settle(messageId, { kind: 'withoutCode' }, []);

  const skip = (messageId: string) => {
    const { message, question } = findQuestion(messageId);
    if (question.kind !== 'notFound') {
      settle(messageId, { kind: 'skipped' }, []);
      return;
    }
    // A change not found: its turn doesn't run; the chat reads as before.
    const { paused, ...rest } = question;
    repo.saveMessage({
      ...message,
      repoQuestion: {
        ...rest,
        answer: { kind: 'skipped' },
        answeredAt: Date.now(),
      },
    });
    if (paused && turns.get(paused.turnId)?.state === 'waiting') {
      turns.update(paused.turnId, (t) => ({
        ...t,
        state: 'cancelled',
        endedAt: Date.now(),
      }));
    }
    chats.chatsChanged();
  };

  /**
   * A change not found, looked for again in the same repositories (a branch
   * pushed since): the question goes, and comes back if there's still none.
   */
  const retry = (messageId: string) => {
    const { message, question, conversation } = findQuestion(messageId);
    const { paused } = question;
    if (question.answer || !paused) return;
    const state = turns.get(paused.turnId)?.state;
    if (state === 'queued' || state === 'running') return;
    const request = repo.message(paused.requestId);
    if (!request) throw new Error('The question it answers was deleted.');
    repo.removeMessage(message.id);
    chats.chatsChanged();
    runner.enqueue({
      conversation,
      request,
      recipe: findRecipe(queries, request.recipeId),
      origin: { kind: 'app' },
      regenerate: paused.regenerate,
      target: paused.target,
      reuseId: paused.turnId,
    });
  };

  /** A folder linked from the question, then read. */
  const linkAndRead = async (messageId: string) => {
    const added = await deps.linkRepository();
    if (!added) return;
    await answerRepos(messageId, [added.id]);
  };

  /** Asks again; the chat keeps reading what it read until it's answered. */
  const reopen = (messageId: string) => {
    const { message, question } = findQuestion(messageId);
    if (!question.answer) return;
    const { answer: _answer, answeredAt: _at, ...open } = question;
    const prefs = deps.prefs();
    repo.saveMessage({
      ...message,
      repoQuestion: {
        ...open,
        // Offered afresh: repositories linked since count.
        candidates: questionCandidates(
          question.kind,
          prefs.repositories,
          lastPick(prefs, question.projectKey),
        ),
      },
    });
    chats.chatsChanged();
  };

  return { answerRepos, answerWithoutCode, skip, retry, linkAndRead, reopen };
}
