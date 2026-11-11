// How a turn ends in the conversation: an answer, a failure said in words,
// or a question (which repository, which issue) that holds it until it's
// answered.

import type { AssistantTurn } from '../../shared/assistant';
import {
  notFoundText,
  targetQuestionText,
  type Conversation,
  type MessageDraft,
  type MessageRule,
  type RepoQuestion,
  type TargetQuestion,
} from '../../shared/conversations';
import { resolveTarget, type DraftTarget } from '../../shared/skills';
import type { Preferences } from '../../shared/settings';
import type { ConversationsRepository } from '../db/conversations';
import { transaction, type Database } from '../db/database';
import type { ChatLog } from './chat-log';
import { lastPick, projectOf, scopeProject } from './chat-project';
import type { FromWorker } from './protocol';
import {
  isChangeSetSkill,
  proposeFromAnswer,
  type ProposeChanges,
} from './change-set-turns';
import { questionCandidates } from './repo-candidates';
import type { Job, TurnQueries, TurnReads } from './turn-request';
import { isActive, type TurnStore } from './turn-store';

type WorkerDone = Extract<FromWorker, { type: 'done' }>;

/** Marks a turn finished (once); false when it already was. */
export type EndTurn = (job: Job, change: Partial<AssistantTurn>) => boolean;

export type TurnEndings = ReturnType<typeof createTurnEndings>;

/** What the running turn holds for its answer. */
export interface AnswerFrame {
  /** The model, for the answer's basis. */
  model: string;
  read: TurnReads;
  /** The rule `rules_propose` put on the answer (the last call's). */
  proposal?: MessageRule;
}

const answerBasis = (
  reply: WorkerDone,
  { model, read }: AnswerFrame,
  ms: number,
) => ({
  branch: reply.repos.find((r) => r.branch)?.branch,
  files: reply.files,
  ...(reply.repos.length ? { repos: reply.repos } : {}),
  ...(reply.resolution ? { resolution: reply.resolution } : {}),
  ...(reply.note ? { note: reply.note } : {}),
  ...(reply.commits.length ? { commits: reply.commits } : {}),
  ...(reply.changed.length ? { changed: reply.changed } : {}),
  ...read,
  model,
  ms,
  ...(reply.firstMs !== undefined ? { firstMs: reply.firstMs } : {}),
  toolMs: reply.toolMs,
  modelCalls: reply.modelCalls,
});

export function createTurnEndings(deps: {
  db: Database;
  repo: ConversationsRepository;
  queries: TurnQueries;
  chats: ChatLog;
  turns: TurnStore;
  prefs: () => Preferences;
  end: EndTurn;
  /** Proposes a change-set skill's answer for review (none: it stays text). */
  proposeChanges?: ProposeChanges;
}) {
  const { repo, queries, chats, turns, end } = deps;

  /**
   * Where the answer goes, on the turn's issue: a named field is the
   * issue's field of that name, else a comment. Only an issue's skill or
   * a field's text drafts.
   */
  const answerTarget = (job: Job): DraftTarget | undefined => {
    if (!job.issueKey) return undefined;
    if (!job.skill) return job.target;
    if (job.skill.scope !== 'issue') return undefined;
    return resolveTarget(
      job.skill.target,
      queries.issueRichFields({ key: job.issueKey }).data,
    );
  };

  /** Writes the answer (with its tool calls before it) and ends the turn. */
  const answer = (job: Job, reply: WorkerDone, frame: AnswerFrame) => {
    const turn = turns.get(job.turnId);
    if (turn?.state !== 'running') return;
    const conversation = repo.get(job.conversationId);
    if (!conversation) {
      end(job, { state: 'cancelled' });
      return;
    }
    const target = answerTarget(job);
    // A draft needs an issue to go to.
    const draft: MessageDraft | undefined =
      target && target.kind !== 'note' && job.issueKey
        ? {
            issueKey: job.issueKey,
            target,
            text: reply.text,
            state: 'draft',
          }
        : undefined;
    const { proposal } = frame;
    // A change set's answer goes to Inbox for review; the chat says so.
    const request = repo.message(job.requestId);
    const text =
      job.skill && isChangeSetSkill(job.skill) && deps.proposeChanges
        ? proposeFromAnswer(deps.proposeChanges, queries, {
            skill: job.skill,
            issueKey: job.issueKey ?? null,
            conversationId: job.conversationId,
            requestMessage: request?.text ?? '',
            answer: reply.text,
          })
        : reply.text;
    const message = transaction(deps.db, () => {
      for (const call of reply.toolCalls) {
        const at = turn.calls?.find((c) => c.id === call.id)?.at;
        chats.addMessage(job.conversationId, {
          role: 'tool',
          text: call.output,
          tool: {
            name: call.name,
            input: call.input,
            ...(call.ms !== undefined ? { ms: call.ms } : {}),
            ...(at !== undefined ? { at } : {}),
          },
        });
      }
      const written = chats.addMessage(job.conversationId, {
        role: 'assistant',
        text,
        ...(job.skill ? { skillId: job.skill.id } : {}),
        ...(draft ? { draft } : {}),
        ...(proposal ? { rule: proposal } : {}),
        basis: answerBasis(
          reply,
          frame,
          Date.now() - (turn.startedAt ?? turn.queuedAt),
        ),
        steps: turn.steps,
      });
      repo.save({ ...conversation, updatedAt: Date.now() });
      return written;
    });
    chats.chatsChanged();
    end(job, { state: 'done', messageId: message.id });
  };

  /** Writes a failed answer, saying why, and ends the turn. */
  const fail = (job: Job, error: string, reason?: AssistantTurn['reason']) => {
    const turn = turns.get(job.turnId);
    if (!isActive(turn)) return;
    const messageId = repo.get(job.conversationId)
      ? chats.post(job.conversationId, {
          role: 'assistant',
          text: '',
          ...(job.skill ? { skillId: job.skill.id } : {}),
          steps: turn.steps,
          error,
          ...(reason ? { reason } : {}),
        }).id
      : undefined;
    end(job, { state: 'failed', error, reason, messageId });
  };

  /**
   * Asks which repository to read (a `system` message with a
   * `repoQuestion`) and parks the turn as `waiting` until it's answered.
   * `notFound` says which key and where it was looked for.
   */
  const pause = (
    job: Job,
    kind: RepoQuestion['kind'],
    projectKey: string,
    notFound?: { issueKey: string; searched: string[] },
  ) => {
    if (!isActive(turns.get(job.turnId))) return;
    if (!repo.get(job.conversationId)) {
      end(job, { state: 'cancelled' });
      return;
    }
    const prefs = deps.prefs();
    const question: RepoQuestion = {
      kind,
      projectKey,
      ...(notFound
        ? { issueKey: notFound.issueKey, searched: notFound.searched }
        : {}),
      candidates: questionCandidates(
        kind,
        prefs.repositories,
        lastPick(prefs, projectKey),
      ),
      paused: {
        turnId: job.turnId,
        requestId: job.requestId,
        ...(job.target ? { target: job.target } : {}),
        regenerate: job.regenerate,
      },
    };
    const message = chats.post(job.conversationId, {
      role: 'system',
      text: notFound
        ? notFoundText(notFound.issueKey, notFound.searched)
        : kind === 'missing'
          ? 'No repository linked'
          : 'Which repository?',
      repoQuestion: question,
    });
    end(job, { state: 'waiting', messageId: message.id });
  };

  /**
   * Asks which issue the turn is for (a `system` message with a
   * `targetQuestion`, a button per tag) and parks it as `waiting`.
   */
  const askTarget = (job: Job) => {
    if (!isActive(turns.get(job.turnId))) return;
    const conversation = repo.get(job.conversationId);
    if (!conversation) {
      end(job, { state: 'cancelled' });
      return;
    }
    const question: TargetQuestion = {
      candidates: conversation.tags,
      paused: {
        turnId: job.turnId,
        requestId: job.requestId,
        ...(job.target ? { target: job.target } : {}),
        regenerate: job.regenerate,
      },
    };
    const message = chats.post(job.conversationId, {
      role: 'system',
      text: targetQuestionText(question),
      targetQuestion: question,
    });
    end(job, { state: 'waiting', messageId: message.id });
  };

  /** Auto couldn't tell which repository to read. */
  const unsure = (job: Job, conversation: Conversation) =>
    pause(
      job,
      'ambiguous',
      job.issueKey
        ? projectOf(queries, job.issueKey)
        : scopeProject(queries, conversation),
    );

  /**
   * No change names the key. Only the user is asked; a rule's turn fails,
   * so no draft is offered for review.
   */
  const notFound = (job: Job, searched: string[]) => {
    const key = job.issueKey ?? '';
    if (turns.get(job.turnId)?.origin.kind === 'app') {
      pause(job, 'notFound', projectOf(queries, key), {
        issueKey: key,
        searched,
      });
    } else {
      fail(job, `${notFoundText(key, searched)}.`, 'no-change');
    }
  };

  return { answer, fail, pause, askTarget, unsure, notFound };
}
