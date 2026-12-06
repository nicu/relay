// The queue: turns run one at a time, each in its own worker (worker.ts),
// on ASSISTANT_CHANNEL (core/channel.ts). Electron-free: conversations.ts
// hands in how to start a worker.

import { randomUUID } from 'node:crypto';
import type {
  ApprovalAnswer,
  AssistantTurn,
  TurnOrigin,
} from '../../shared/assistant';
import { cliModelName, type CliTool } from '../../shared/assistant-cli';
import {
  chatTarget,
  type Conversation,
  type ConversationMessage,
  type MessageRule,
} from '../../shared/conversations';
import type { DraftTarget, Skill } from '../../shared/skills';
import type { Preferences } from '../../shared/settings';
import type { ConversationsRepository } from '../db/conversations';
import type { McpToolDef } from '../mcp/types';
import { answerDataTool, seesPictures } from './data-tools';
import {
  ChannelError,
  mainEnd,
  processPort,
  type MainChannel,
} from '../core/channel';
import {
  ASSISTANT_CHANNEL,
  type TurnEnding,
  type TurnProgress,
} from './protocol';
import type { EndTurn, TurnEndings } from './turn-endings';
import {
  failure,
  RepoMissing,
  TargetMissing,
  type Job,
  type PreparedTurn,
  TURN_MS,
} from './turn-request';
import { isActive, withProgress, type TurnStore } from './turn-store';
import { keepSession } from './turn-models';

/** How long a stopped worker has to kill its git and ripgrep and exit. */
const STOP_GRACE_MS = 2000;

/** The worker as main sees it: a utility process, or a stand-in. */
export interface TurnWorker {
  on(event: 'message', listener: (message: unknown) => void): unknown;
  on(event: 'exit', listener: () => void): unknown;
  once(event: 'exit', listener: () => void): unknown;
  postMessage(message: unknown): void;
  kill(): unknown;
}

/** A started worker and main's end of its channel. */
interface StartedWorker {
  forked: TurnWorker;
  channel: MainChannel<typeof ASSISTANT_CHANNEL>;
}

/**
 * A turn to queue, answering `request`, for the chat's target as it stands
 * (`chatTarget`: its only tag, or the one picked).
 */
export interface TurnAsk {
  conversation: Conversation;
  request: ConversationMessage;
  skill: Skill | null;
  origin: TurnOrigin;
  regenerate?: boolean;
  target?: DraftTarget;
  /** A turn that waited on a repository question runs again under its id. */
  reuseId?: string;
}

/** The turn running now, with its worker. */
interface Running {
  job: Job;
  conversation: Conversation;
  child: StartedWorker;
  /** Cancels its `turn` request (Stop, a stopped chat): the worker stops it. */
  cancel: AbortController;
  /** The model, for the answer's basis. */
  model: string;
  /** Data tools this turn may call, by name. */
  dataTools: Map<string, McpToolDef>;
  /** Its model takes pictures in a tool's result (`seesPictures`). */
  pictures: boolean;
  /** What of Jira the turn was given, for the answer's basis. */
  read: PreparedTurn['read'];
  /** The rule `propose_rule` put on the answer (the last call's). */
  proposal?: MessageRule;
  /** The coding agent answering, if one (its session is kept). */
  agent?: CliTool;
  /** What the agent waits for the user to answer. */
  asking?: { id: string; key: string; answer: (said: ApprovalAnswer) => void };
}

export type TurnRunner = ReturnType<typeof createTurnRunner>;

/**
 * Asks the worker to stop (it kills its git and ripgrep, then exits);
 * killed outright if it hasn't after a grace period.
 */
function stopWorker({ forked, channel }: StartedWorker) {
  const kill = setTimeout(() => forked.kill(), STOP_GRACE_MS);
  forked.once('exit', () => clearTimeout(kill));
  try {
    channel.tell('stop', null);
  } catch {
    clearTimeout(kill);
    forked.kill();
  }
  channel.close('The Assistant stopped.');
}

export function createTurnRunner(deps: {
  repo: ConversationsRepository;
  turns: TurnStore;
  prefs: () => Preferences;
  /** `queued`: the requests still waiting behind the turn. */
  prepare: (
    job: Job,
    conversation: Conversation,
    queued: readonly string[],
  ) => PreparedTurn;
  /** Starts a worker; may throw. */
  fork: () => TurnWorker;
  /** The endings, given how to mark a turn finished. */
  endings: (end: EndTurn) => TurnEndings;
}) {
  const { repo, turns } = deps;
  const queue: Job[] = [];
  let running: Running | null = null;
  /** What each chat said "Allow for this chat" to, by chat (kept while the app runs). */
  const allowedInChat = new Map<string, Set<string>>();

  /** The running turn's open approval, answered (no: it ended unanswered). */
  const settleAsk = (said: ApprovalAnswer) => {
    const asking = running?.asking;
    if (!running || !asking) return;
    running.asking = undefined;
    const { turnId } = running.job;
    turns.update(turnId, ({ approval: _shown, ...turn }) => turn);
    asking.answer(said);
  };

  /** Marks a turn finished (once); a running one's worker is stopped and the next starts. */
  const endTurn: EndTurn = (job, change) => {
    if (running?.job.turnId === job.turnId) {
      settleAsk('deny');
      running.cancel.abort();
      stopWorker(running.child);
      running = null;
      setImmediate(pump);
    }
    if (!isActive(turns.get(job.turnId))) return false;
    turns.update(job.turnId, (t) => ({ ...t, ...change, endedAt: Date.now() }));
    return true;
  };

  const endings = deps.endings(endTurn);

  /** Queues a turn; it runs when the ones before it end. */
  const enqueue = ({
    conversation,
    request,
    skill,
    origin,
    regenerate = false,
    target,
    reuseId,
  }: TurnAsk): string => {
    const turnId = reuseId ?? randomUUID();
    const issueKey = chatTarget(conversation) ?? undefined;
    const turn: AssistantTurn = {
      id: turnId,
      conversationId: conversation.id,
      ...(issueKey ? { issueKey } : {}),
      ...(skill ? { skillId: skill.id, skillName: skill.name } : {}),
      // A draft goes to one issue: an issue's skill or a field's text.
      drafts: skill
        ? skill.scope === 'issue' && skill.target.kind !== 'note'
        : !!target,
      origin,
      state: 'queued',
      queuedAt: Date.now(),
      steps: [],
    };
    turns.add(turn);
    const job: Job = {
      turnId,
      conversationId: conversation.id,
      requestId: request.id,
      skill,
      ...(issueKey ? { issueKey } : {}),
      ...(!skill && target ? { target } : {}),
      regenerate,
    };
    // The user's own questions go before queued rule and scheduled turns.
    const behind =
      origin.kind === 'app'
        ? queue.findIndex(
            (queued) => turns.get(queued.turnId)?.origin.kind !== 'app',
          )
        : -1;
    if (behind === -1) queue.push(job);
    else queue.splice(behind, 0, job);
    // Let the caller return its ids before the turn starts.
    setImmediate(pump);
    return turnId;
  };

  /** Starts the next queued turn when none is running. */
  const pump = () => {
    while (!running && queue.length > 0) {
      const job = queue.shift()!;
      if (turns.get(job.turnId)?.state !== 'queued') continue;
      if (!repo.get(job.conversationId)) {
        endTurn(job, { state: 'cancelled' });
        continue;
      }
      start(job);
    }
  };

  // Its worker, not its turn: a turn resumed after a repository question
  // keeps its id on a new worker, and the old one's late exit or message
  // isn't the new run's.
  const mine = (child: StartedWorker) => running?.child === child;

  /** A new worker's channel, once: it serves whichever turn it runs now. */
  const attach = (forked: TurnWorker): StartedWorker => {
    const child: StartedWorker = {
      forked,
      channel: mainEnd(
        ASSISTANT_CHANNEL,
        processPort(forked),
        {
          tool: async ({ name, input }) => {
            if (!running || !mine(child))
              throw new Error('That turn has ended.');
            const { text, images } = await answerDataTool(
              running.dataTools,
              name,
              input,
              { pictures: running.pictures },
            );
            return { text, ...(images ? { images } : {}) };
          },
          approve: (ask, { signal }) => {
            if (!running || !mine(child))
              return Promise.resolve<ApprovalAnswer>('deny');
            const turn = running;
            const conversationId = turn.job.conversationId;
            if (allowedInChat.get(conversationId)?.has(ask.key))
              return Promise.resolve<ApprovalAnswer>('allow');
            // One at a time: an earlier one still open is a no.
            settleAsk('deny');
            const { key, ...shown } = ask;
            const id = randomUUID();
            return new Promise<ApprovalAnswer>((resolve) => {
              const answer = (said: ApprovalAnswer) => {
                if (said === 'allowChat') {
                  const allowed =
                    allowedInChat.get(conversationId) ?? new Set();
                  allowed.add(key);
                  allowedInChat.set(conversationId, allowed);
                }
                resolve(said);
              };
              turn.asking = { id, key, answer };
              turns.update(turn.job.turnId, (t) => ({
                ...t,
                approval: { id, ...shown },
              }));
              signal.addEventListener(
                'abort',
                () => {
                  if (turn.asking?.id === id) settleAsk('deny');
                },
                { once: true },
              );
            });
          },
        },
        {
          progress: (progress) => {
            if (running && mine(child)) onProgress(running.job, progress);
          },
        },
      ),
    };
    forked.on('exit', () => {
      child.channel.close('The Assistant stopped unexpectedly.');
      if (running && mine(child))
        endings.fail(running.job, 'The Assistant stopped unexpectedly.');
    });
    return child;
  };

  /** What the running turn is doing. */
  const onProgress = (job: Job, progress: TurnProgress) =>
    turns.update(job.turnId, (turn) => withProgress(turn, progress));

  /** How the running turn ended. */
  const onEnded = (job: Job, conversation: Conversation, reply: TurnEnding) => {
    switch (reply.type) {
      case 'done':
        if (running) {
          const agent = running.agent;
          endings.answer(job, reply, running);
          const answerId = turns.get(job.turnId)?.messageId;
          if (agent && reply.session && answerId)
            keepSession(job.conversationId, agent, reply.session, answerId);
        }
        break;
      case 'failed':
        endings.fail(job, reply.error);
        break;
      case 'unsure':
        endings.unsure(job, conversation);
        break;
      case 'notFound':
        endings.notFound(job, reply.searched);
        break;
    }
  };

  /** What the worker needs; null when the turn ended here instead. */
  const prepareOrEnd = (job: Job, conversation: Conversation) => {
    try {
      return deps.prepare(
        job,
        conversation,
        queue.map((queued) => queued.requestId),
      );
    } catch (error) {
      if (error instanceof RepoMissing) {
        endings.pause(job, 'missing', error.projectKey);
      } else if (error instanceof TargetMissing) {
        endings.askTarget(job);
      } else {
        const { error: text, reason } = failure(error);
        endings.fail(job, text, reason);
      }
      setImmediate(pump);
      return null;
    }
  };

  const start = (job: Job) => {
    const conversation = repo.get(job.conversationId)!;
    turns.update(job.turnId, (turn) => ({
      ...turn,
      state: 'running',
      startedAt: Date.now(),
    }));
    const prepared = prepareOrEnd(job, conversation);
    if (!prepared) return;
    const { message, tools, read } = prepared;
    let child: StartedWorker;
    try {
      child = attach(deps.fork());
    } catch {
      endings.fail(job, 'The Assistant couldn’t start.');
      setImmediate(pump);
      return;
    }
    const cancel = new AbortController();
    running = {
      job,
      conversation,
      child,
      cancel,
      model: message.endpoint.cli
        ? cliModelName(message.endpoint.cli.tool, message.endpoint.model)
        : message.endpoint.model,
      dataTools: new Map(tools.map((tool) => [tool.name, tool])),
      pictures: seesPictures(message.endpoint),
      read,
      ...(message.endpoint.cli ? { agent: message.endpoint.cli.tool } : {}),
    };
    // Its answer is how it ended; past its time limit it's cancelled. A
    // turn that already ended here (Stop, its chat gone) hears neither.
    const worker = child;
    child.channel
      .request('turn', message, {
        timeoutMs: prepared.limitMs ?? TURN_MS,
        signal: cancel.signal,
      })
      .then(
        (ending) => {
          if (running && mine(worker))
            onEnded(running.job, running.conversation, ending);
        },
        (error: unknown) => {
          if (!running || !mine(worker)) return;
          endings.fail(
            running.job,
            error instanceof ChannelError && error.timedOut
              ? 'The Assistant took too long.'
              : 'The Assistant couldn’t start.',
          );
        },
      );
  };

  /** Stops a conversation's queued and running turns, writing nothing. */
  const stopConversation = (conversationId: string) => {
    for (const job of queue.filter(
      (j) => j.conversationId === conversationId,
    )) {
      queue.splice(queue.indexOf(job), 1);
      endTurn(job, { state: 'cancelled' });
    }
    if (running?.job.conversationId === conversationId) {
      endTurn(running.job, { state: 'cancelled' });
    }
    // A turn waiting on a question won't run when it's answered.
    for (const turn of Object.values(turns.all())) {
      if (turn.conversationId === conversationId && turn.state === 'waiting') {
        turns.update(turn.id, (t) => ({ ...t, state: 'cancelled' }));
      }
    }
  };

  /** A queued or running turn that `matches`, and its chat. */
  const activeTurn = (matches: (job: Job) => boolean) => {
    const job = [...queue, running?.job].find(
      (queued): queued is Job =>
        !!queued && isActive(turns.get(queued.turnId)) && matches(queued),
    );
    return job
      ? { conversationId: job.conversationId, turnId: job.turnId }
      : undefined;
  };

  /**
   * The user's answer to what the running turn's agent asks (its id, from
   * the turn's `approval`); false when it isn't asked any more.
   */
  const answerApproval = (
    turnId: string,
    approvalId: string,
    said: ApprovalAnswer,
  ) => {
    if (running?.job.turnId !== turnId || running.asking?.id !== approvalId)
      return false;
    settleAsk(said);
    return true;
  };

  /** `propose_rule`'s card, on the running turn. */
  const propose = (proposal: MessageRule) => {
    if (running) running.proposal = proposal;
  };

  /**
   * Its account closed: the turn running and any waiting go, with nothing
   * written (the turns live with the account's windows, which start again).
   */
  const stopAll = () => {
    queue.splice(0);
    settleAsk('deny');
    if (running) {
      running.cancel.abort();
      stopWorker(running.child);
      running = null;
    }
  };

  return {
    enqueue,
    stopConversation,
    activeTurn,
    propose,
    answerApproval,
    stopAll,
  };
}
