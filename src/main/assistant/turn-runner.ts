// The queue: turns run one at a time, each in its own worker (worker.ts).
// Electron-free: conversations.ts hands in how to start a worker.

import { randomUUID } from 'node:crypto';
import type { AssistantTurn, TurnOrigin } from '../../shared/assistant';
import {
  chatTarget,
  type Conversation,
  type ConversationMessage,
  type MessageRule,
} from '../../shared/conversations';
import type { DraftTarget, Recipe } from '../../shared/recipes';
import type { Preferences } from '../../shared/settings';
import type { ConversationsRepository } from '../db/conversations';
import type { McpToolDef } from '../mcp/types';
import { runDataTool } from './data-tools';
import type { FromWorker, ToWorker } from './protocol';
import type { EndTurn, TurnEndings } from './turn-endings';
import {
  failure,
  RepoMissing,
  TargetMissing,
  type Job,
  type PreparedTurn,
} from './turn-request';
import { isActive, withProgress, type TurnStore } from './turn-store';

/** A turn still going after this long is stopped. */
const TURN_LIMIT = 10 * 60_000;

/** How long a stopped worker has to kill its git and ripgrep and exit. */
const STOP_GRACE_MS = 2000;

/** The worker as main sees it: a utility process, or a stand-in. */
export interface TurnWorker {
  on(event: 'message', listener: (reply: FromWorker) => void): unknown;
  on(event: 'exit', listener: () => void): unknown;
  once(event: 'exit', listener: () => void): unknown;
  postMessage(message: ToWorker): void;
  kill(): unknown;
}

/**
 * A turn to queue, answering `request`, for the chat's target as it stands
 * (`chatTarget`: its only tag, or the one picked).
 */
export interface TurnAsk {
  conversation: Conversation;
  request: ConversationMessage;
  recipe: Recipe | null;
  origin: TurnOrigin;
  regenerate?: boolean;
  target?: DraftTarget;
  /** A turn that waited on a repository question runs again under its id. */
  reuseId?: string;
}

/** The turn running now, with its worker. */
interface Running {
  job: Job;
  child: TurnWorker;
  timer: NodeJS.Timeout;
  /** The model, for the answer's basis. */
  model: string;
  /** Data tools this turn may call, by name. */
  dataTools: Map<string, McpToolDef>;
  /** What of Jira the turn was given, for the answer's basis. */
  read: PreparedTurn['read'];
  /** The rule `rules_propose` put on the answer (the last call's). */
  proposal?: MessageRule;
}

export type TurnRunner = ReturnType<typeof createTurnRunner>;

/**
 * Asks the worker to stop (it kills its git and ripgrep, then exits);
 * killed outright if it hasn't after a grace period.
 */
function stopWorker(child: TurnWorker) {
  const kill = setTimeout(() => child.kill(), STOP_GRACE_MS);
  child.once('exit', () => clearTimeout(kill));
  try {
    child.postMessage({ type: 'stop' });
  } catch {
    clearTimeout(kill);
    child.kill();
  }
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

  /** Marks a turn finished (once); a running one's worker is stopped and the next starts. */
  const endTurn: EndTurn = (job, change) => {
    if (running?.job.turnId === job.turnId) {
      clearTimeout(running.timer);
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
    recipe,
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
      ...(recipe ? { recipeId: recipe.id, recipeName: recipe.name } : {}),
      // A draft goes to one issue: an issue's recipe or a field's text.
      drafts: recipe
        ? recipe.scope === 'issue' && recipe.target.kind !== 'note'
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
      recipe,
      ...(issueKey ? { issueKey } : {}),
      ...(!recipe && target ? { target } : {}),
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
  const mine = (child: TurnWorker) => running?.child === child;

  /** One message from the worker, while its turn is the one running. */
  const onReply = (
    job: Job,
    conversation: Conversation,
    child: TurnWorker,
    reply: FromWorker,
  ) => {
    switch (reply.type) {
      case 'step':
      case 'delta':
      case 'call':
      case 'callEnd':
        turns.update(job.turnId, (turn) => withProgress(turn, reply));
        break;
      case 'tool':
        void runDataTool(
          running?.dataTools,
          reply.name,
          reply.input,
          deps.prefs(),
        ).then((text) => {
          if (!mine(child)) return;
          try {
            child.postMessage({
              type: 'toolResult',
              callId: reply.callId,
              text,
            });
          } catch {
            // The worker is gone; its exit ends the turn.
          }
        });
        break;
      case 'done':
        if (running) endings.answer(job, reply, running);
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
    let child: TurnWorker;
    try {
      child = deps.fork();
    } catch {
      endings.fail(job, "The Assistant couldn't start.");
      setImmediate(pump);
      return;
    }
    const timer = setTimeout(
      () => endings.fail(job, 'The Assistant took too long.'),
      TURN_LIMIT,
    );
    running = {
      job,
      child,
      timer,
      model: message.endpoint.model,
      dataTools: new Map(tools.map((tool) => [tool.name, tool])),
      read,
    };
    child.on('message', (reply) => {
      if (mine(child)) onReply(job, conversation, child, reply);
    });
    child.on('exit', () => {
      if (mine(child)) endings.fail(job, 'The Assistant stopped unexpectedly.');
    });
    try {
      child.postMessage(message);
    } catch {
      endings.fail(job, "The Assistant couldn't start.");
    }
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

  /** `rules_propose`'s card, on the running turn. */
  const propose = (proposal: MessageRule) => {
    if (running) running.proposal = proposal;
  };

  return { enqueue, stopConversation, activeTurn, propose };
}
