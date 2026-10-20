// Conversations with the Assistant (docs/assistant.md › Conversations):
// store `assistant.turns`; `assistant.startConversation`, `assistant.send`,
// `assistant.runRecipe`, `assistant.stop`, `assistant.regenerate`,
// `assistant.applyDraft`. Turns queue and run one at a time, each in its own
// utility process (worker.ts); what they write is stored in `conversations`
// / `conversation_messages`. Rules run recipes headless through
// `assistant.runRecipe` and watch `assistant.turns` for theirs finishing.

import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { utilityProcess, type UtilityProcess } from 'electron';
import { z } from 'zod';
import {
  endpointUrl,
  type AssistantTurn,
  type TurnOrigin,
} from '../../shared/assistant';
import {
  CONTEXT_PARTS,
  type Conversation,
  type ConversationMessage,
  type ConversationScope,
  type ContextPart,
  type MessageDraft,
} from '../../shared/conversations';
import { mutationTopics } from '../../shared/data/mutations';
import { topics, type Topic } from '../../shared/data/topics';
import { markdownAdf } from '../../shared/markdown-adf';
import type { Recipe } from '../../shared/recipes';
import { adfToEditor, editorToAdf } from '../../shared/rich-text';
import type { AppContext } from '../core/context';
import type { Mutations, RecordUndo } from '../data/mutations';
import type { Queries } from '../data/queries';
import type { UndoPlan } from '../data/undo';
import {
  createConversationsRepository,
  onConversationsRemoved,
} from '../db/conversations';
import { transaction } from '../db/database';
import type { McpCaller, McpToolDef, McpToolset } from '../mcp/types';
import { gatherIssueContext } from './context';
import {
  generalInstructions,
  issueInstructions,
  recipeRequest,
} from './prompts';
import type {
  DataToolSpec,
  FromWorker,
  HistoryMessage,
  StartTurn,
  ToWorker,
} from './protocol';
import { repoCandidates, type RepoIssue } from './repositories';
export interface ConversationDeps {
  queries: Queries;
  mutations: Mutations;
  /** The undo stack's `record` (features/undo.ts). */
  record: RecordUndo;
  /** Tells every window the topics changed. */
  changed: (topics: Topic[]) => void;
  /** Relay's data for general conversations: the MCP server's tools (read ones only). */
  mcpTools: McpToolset;
}

/** A turn still going after this long is stopped. */
const TURN_LIMIT = 10 * 60_000;

/** How long a stopped worker has to kill its git and ripgrep and exit. */
const STOP_GRACE_MS = 2000;

/** Finished turns kept in the store; older ones are dropped. */
const KEEP_FINISHED = 20;

/** A data tool's answer is cut to this for the model. */
const DATA_TOOL_MAX = 30_000;

/** Earlier tool results replayed to the model, newest kept. */
const HISTORY_TOOLS = 8;

/** Earlier messages replayed to the model, newest kept. */
const HISTORY_MAX = 40;

/**
 * Read tools a conversation doesn't get: they fetch or reveal app plumbing
 * (a refresh, a rule run, approval requests, settings, tabs) rather than
 * Jira work.
 */
const DATA_TOOLS_LEFT_OUT = new Set([
  'refresh',
  'rules_run',
  'rules_export',
  'get_request',
  'settings_get',
  'tabs_list',
]);

/** The Assistant as an MCP caller: read-only, so write tools refuse. */
const CALLER: McpCaller = {
  client: {
    id: 'relay-assistant',
    kind: 'other',
    label: 'Relay Assistant',
    access: 'read',
    createdAt: 0,
    lastUsedAt: null,
    reportedName: null,
    reportedVersion: null,
  },
  canWrite: false,
};

/** A turn that can't start, with why in words for the user (and what fixes it). */
class TurnError extends Error {
  constructor(
    message: string,
    readonly reason?: AssistantTurn['reason'],
  ) {
    super(message);
  }
}

/** A queued turn: the request it answers, and how. */
interface Job {
  turnId: string;
  conversationId: string;
  /** The user message it answers. */
  requestId: string;
  recipe: Recipe | null;
  /** Answering an earlier request again: history stops before it. */
  regenerate: boolean;
}

/** The turn running now, with its worker. */
interface Running {
  job: Job;
  child: UtilityProcess;
  timer: NodeJS.Timeout;
  /** The model, for the answer's basis. */
  model: string;
  /** Data tools this turn may call, by name. */
  dataTools: Map<string, McpToolDef>;
}

/** A title from the first words asked. */
function titleFrom(text: string) {
  const flat = text.replace(/\s+/g, ' ').trim();
  return flat.length > 60 ? `${flat.slice(0, 60).trimEnd()}…` : flat;
}

/** A general conversation's title from its scope. */
function scopeTitle(scope: ConversationScope | undefined) {
  switch (scope?.kind) {
    case 'issues':
      return `Issues ${scope.keys.join(', ')}`;
    case 'epic':
      return `Epic ${scope.key}`;
    case 'myWork':
      return 'My work';
    case 'sprint':
      return scope.name ?? 'Open sprint';
    case 'jql':
      return titleFrom(`JQL: ${scope.jql}`);
    default:
      return 'New conversation';
  }
}

/** Every user-facing failure keeps its words; anything else is generic. */
function failure(error: unknown) {
  if (error instanceof TurnError) {
    return { error: error.message, reason: error.reason };
  }
  console.error(error);
  return { error: "The Assistant couldn't start." };
}

export function registerConversations(
  context: AppContext,
  deps: ConversationDeps,
) {
  const { commands, stores, secrets } = context;
  stores.define('assistant.turns', {});
  const repo = createConversationsRepository(context.db);

  const queue: Job[] = [];
  let running: Running | null = null;

  const conversationsChanged = (more: Topic[] = []) =>
    deps.changed([topics.conversations(), ...more]);

  // --- The store -----------------------------------------------------------

  const turns = () => stores.get('assistant.turns');
  const updateTurn = (
    id: string,
    change: (turn: AssistantTurn) => AssistantTurn,
  ) => {
    const turn = turns()[id];
    if (turn)
      stores.set('assistant.turns', prune({ ...turns(), [id]: change(turn) }));
  };
  // Drops the oldest finished turns past KEEP_FINISHED; active ones stay.
  const prune = (all: Record<string, AssistantTurn>) => {
    const finished = Object.values(all)
      .filter((turn) => turn.state !== 'queued' && turn.state !== 'running')
      .sort(
        (a, b) =>
          (b.endedAt ?? b.startedAt ?? b.queuedAt) -
          (a.endedAt ?? a.startedAt ?? a.queuedAt),
      );
    if (finished.length <= KEEP_FINISHED) return all;
    const kept = { ...all };
    for (const turn of finished.slice(KEEP_FINISHED)) delete kept[turn.id];
    return kept;
  };

  // --- Recipes and data tools ---------------------------------------------

  const recipes = () => deps.queries.recipes({}).data;
  const findRecipe = (id: string | undefined) =>
    id ? (recipes().find((recipe) => recipe.id === id) ?? null) : null;

  /** The MCP server's read tools a general conversation may call. */
  const dataTools = () =>
    deps.mcpTools
      .tools()
      .filter(
        (tool) =>
          tool.mode === 'read' &&
          !DATA_TOOLS_LEFT_OUT.has(tool.name) &&
          (tool.available?.() ?? true),
      );

  const toolSpec = (tool: McpToolDef): DataToolSpec => {
    let inputSchema: Record<string, unknown>;
    try {
      // Without `$schema`: some endpoints refuse a draft they don't know.
      const { $schema: _draft, ...schema } = z.toJSONSchema(
        z.object(tool.input),
        { io: 'input', unrepresentable: 'any' },
      ) as Record<string, unknown>;
      inputSchema = schema;
    } catch {
      inputSchema = { type: 'object', properties: {} };
    }
    return { name: tool.name, description: tool.description, inputSchema };
  };

  // --- Conversations and messages -------------------------------------------

  const createConversation = (input: {
    issueKey?: string;
    scope?: ConversationScope;
    title?: string;
    repos?: Conversation['repos'];
    context?: ContextPart[];
    origin?: TurnOrigin;
  }): Conversation => {
    const now = Date.now();
    const conversation: Conversation = {
      id: randomUUID(),
      ...(input.issueKey ? { issueKey: input.issueKey } : {}),
      ...(!input.issueKey && input.scope ? { scope: input.scope } : {}),
      title:
        input.title?.trim() ||
        (input.issueKey ? input.issueKey : scopeTitle(input.scope)),
      repos: input.repos ?? 'auto',
      context: input.context ?? (input.issueKey ? [...CONTEXT_PARTS] : []),
      origin: input.origin ?? { kind: 'app' },
      createdAt: now,
      updatedAt: now,
    };
    repo.save(conversation);
    return conversation;
  };

  /** Bumps the conversation in the list (the newest activity first). */
  const touch = (id: string) => {
    const conversation = repo.get(id);
    if (conversation) repo.save({ ...conversation, updatedAt: Date.now() });
  };

  const addMessage = (
    conversationId: string,
    fields: Omit<ConversationMessage, 'id' | 'conversationId' | 'createdAt'>,
  ): ConversationMessage => {
    const message: ConversationMessage = {
      id: randomUUID(),
      conversationId,
      createdAt: Date.now(),
      ...fields,
    };
    repo.addMessage(message);
    return message;
  };

  // --- The queue ------------------------------------------------------------

  /** Queues a turn answering `request`; it runs when the ones before it end. */
  const enqueue = (
    conversation: Conversation,
    request: ConversationMessage,
    recipe: Recipe | null,
    origin: TurnOrigin,
    regenerate = false,
  ): string => {
    const turnId = randomUUID();
    const turn: AssistantTurn = {
      id: turnId,
      conversationId: conversation.id,
      ...(conversation.issueKey ? { issueKey: conversation.issueKey } : {}),
      ...(recipe ? { recipeId: recipe.id, recipeName: recipe.name } : {}),
      drafts:
        !!recipe && recipe.target.kind !== 'note' && !!conversation.issueKey,
      origin,
      state: 'queued',
      queuedAt: Date.now(),
      steps: [],
    };
    stores.set('assistant.turns', prune({ ...turns(), [turnId]: turn }));
    const job: Job = {
      turnId,
      conversationId: conversation.id,
      requestId: request.id,
      recipe,
      regenerate,
    };
    // The user's own questions go before queued rule and scheduled turns.
    const behind =
      origin.kind === 'app'
        ? queue.findIndex(
            (queued) => turns()[queued.turnId]?.origin.kind !== 'app',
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
      if (turns()[job.turnId]?.state !== 'queued') continue;
      if (!repo.get(job.conversationId)) {
        endTurn(job, { state: 'cancelled' });
        continue;
      }
      start(job);
    }
  };

  // Asks the worker to stop (it kills its git and ripgrep, then exits);
  // killed outright if it hasn't after a grace period.
  const stopWorker = (child: UtilityProcess) => {
    const kill = setTimeout(() => child.kill(), STOP_GRACE_MS);
    child.once('exit', () => clearTimeout(kill));
    try {
      child.postMessage({ type: 'stop' } satisfies ToWorker);
    } catch {
      clearTimeout(kill);
      child.kill();
    }
  };

  /** Marks a turn finished (once); a running one's worker is stopped and the next starts. */
  const endTurn = (job: Job, change: Partial<AssistantTurn>) => {
    if (running?.job.turnId === job.turnId) {
      clearTimeout(running.timer);
      stopWorker(running.child);
      running = null;
      setImmediate(pump);
    }
    const turn = turns()[job.turnId];
    if (!turn || (turn.state !== 'queued' && turn.state !== 'running')) {
      return false;
    }
    updateTurn(job.turnId, (t) => ({ ...t, ...change, endedAt: Date.now() }));
    return true;
  };

  /** Writes a failed answer, saying why, and ends the turn. */
  const fail = (job: Job, error: string, reason?: AssistantTurn['reason']) => {
    const turn = turns()[job.turnId];
    if (!turn || (turn.state !== 'queued' && turn.state !== 'running')) return;
    let messageId: string | undefined;
    if (repo.get(job.conversationId)) {
      messageId = addMessage(job.conversationId, {
        role: 'assistant',
        text: '',
        ...(job.recipe ? { recipeId: job.recipe.id } : {}),
        steps: turn.steps,
        error,
        ...(reason ? { reason } : {}),
      }).id;
      touch(job.conversationId);
      conversationsChanged();
    }
    endTurn(job, { state: 'failed', error, reason, messageId });
  };

  /** Writes the answer (with its tool calls before it) and ends the turn. */
  const answer = (job: Job, reply: Extract<FromWorker, { type: 'done' }>) => {
    const turn = turns()[job.turnId];
    if (!running || !turn || turn.state !== 'running') return;
    const conversation = repo.get(job.conversationId);
    if (!conversation) {
      endTurn(job, { state: 'cancelled' });
      return;
    }
    const target = job.recipe?.target;
    // A draft needs an issue to go to.
    const draft: MessageDraft | undefined =
      target && target.kind !== 'note' && conversation.issueKey
        ? { target, text: reply.text, state: 'draft' }
        : undefined;
    const model = running.model;
    const message = transaction(context.db, () => {
      for (const call of reply.toolCalls) {
        addMessage(job.conversationId, {
          role: 'tool',
          text: call.output,
          tool: { name: call.name, input: call.input },
        });
      }
      const written = addMessage(job.conversationId, {
        role: 'assistant',
        text: reply.text,
        ...(job.recipe ? { recipeId: job.recipe.id } : {}),
        ...(draft ? { draft } : {}),
        basis: {
          branch: reply.repos.find((r) => r.branch)?.branch,
          files: reply.files,
          ...(reply.repos.length ? { repos: reply.repos } : {}),
          ...(reply.resolution ? { resolution: reply.resolution } : {}),
          ...(reply.note ? { note: reply.note } : {}),
          model,
          ms: Date.now() - (turn.startedAt ?? turn.queuedAt),
        },
        steps: turn.steps,
      });
      repo.save({ ...conversation, updatedAt: Date.now() });
      return written;
    });
    conversationsChanged();
    endTurn(job, { state: 'done', messageId: message.id });
  };

  // --- What a turn sends the worker -----------------------------------------

  /** The request message as the model reads it: a recipe's prompt, or the words. */
  const requestText = (
    message: ConversationMessage,
    issueKey: string | null,
  ) => {
    const recipe = findRecipe(message.recipeId);
    return recipe ? recipeRequest(recipe, issueKey) : message.text;
  };

  const history = (job: Job, issueKey: string | null): HistoryMessage[] => {
    const messages = repo.messages(job.conversationId);
    const at = messages.findIndex((m) => m.id === job.requestId);
    // Requests of other turns still waiting aren't history yet.
    const waiting = new Set(queue.map((queued) => queued.requestId));
    const pool = job.regenerate
      ? messages.slice(0, Math.max(at, 0))
      : messages.filter((m) => m.id !== job.requestId && !waiting.has(m.id));
    const kept = pool
      .filter((m) => !(m.role === 'assistant' && (m.error || !m.text.trim())))
      .slice(-HISTORY_MAX);
    // Only the newest few tool results: they're long.
    const tools = kept.filter((m) => m.role === 'tool');
    const dropped = new Set(
      tools
        .slice(0, Math.max(0, tools.length - HISTORY_TOOLS))
        .map((m) => m.id),
    );
    return kept.flatMap((m): HistoryMessage[] => {
      if (m.role === 'tool') {
        return dropped.has(m.id) || !m.tool
          ? []
          : [
              {
                role: 'tool',
                name: m.tool.name,
                input: m.tool.input,
                output: m.text,
              },
            ];
      }
      if (m.role === 'user') {
        return [{ role: 'user', text: requestText(m, issueKey) }];
      }
      return [{ role: 'assistant', text: m.draft?.text ?? m.text }];
    });
  };

  /** Everything the worker needs, or why the turn can't start. */
  const prepare = (
    job: Job,
    conversation: Conversation,
  ): { message: StartTurn; tools: McpToolDef[] } => {
    const prefs = stores.get('app.preferences');
    const settings = prefs.assistant;
    if (settings.provider === 'off' || !settings.model.trim()) {
      throw new TurnError('Choose a model in Settings › Model.', 'no-model');
    }
    const apiKey = secrets.get('assistant.apiKey') ?? undefined;
    const endpoint = endpointUrl(settings.baseUrl, '', apiKey !== undefined);
    if ('error' in endpoint) throw new TurnError(endpoint.error);

    const { recipe } = job;
    // The chips, narrowed to what the recipe reads (the epic is a chip only).
    const parts = recipe
      ? conversation.context.filter(
          (part) =>
            part === 'epic' || (recipe.reads as ContextPart[]).includes(part),
        )
      : conversation.context;
    const key = conversation.issueKey ?? null;
    const request = repo.message(job.requestId);
    if (!request) throw new TurnError('The question was deleted.');

    let instructions: string;
    let tools: McpToolDef[] = [];
    let repoIssue: RepoIssue | null = null;
    if (key) {
      const details = deps.queries.issueDetails({ key }).data;
      if (!details)
        throw new TurnError(`${key} isn't in Relay yet. Open it first.`);
      instructions = issueInstructions(
        gatherIssueContext(deps.queries, key, parts),
        key,
      );
      repoIssue = {
        key,
        projectKey: details.issue.projectKey,
        components: details.components,
        labels: details.labels,
      };
    } else {
      tools = dataTools();
      instructions = generalInstructions(
        conversation.scope,
        parts.includes('code'),
      );
    }

    let code: StartTurn['code'] = null;
    if (parts.includes('code')) {
      const candidates = repoCandidates(
        prefs.repositories,
        repoIssue,
        conversation.repos,
      );
      if (candidates.repos.length > 0 || candidates.mapped.length > 0) {
        code = candidates;
      } else if (recipe?.reads.includes('code') && repoIssue) {
        throw new TurnError(
          conversation.repos === 'auto'
            ? `No repository serves ${repoIssue.projectKey}. Add one in Settings › Model › Repositories.`
            : 'None of the picked repositories is linked any more. Pick others, or add one in Settings › Model › Repositories.',
          'no-repo',
        );
      }
    }

    const message: StartTurn = {
      type: 'turn',
      endpoint: {
        baseUrl: settings.baseUrl.trim(),
        model: settings.model.trim(),
        apiKey,
      },
      instructions,
      history: history(job, key),
      request: requestText(request, key),
      issueKey: key,
      code,
      dataTools: tools.map(toolSpec),
    };
    return { message, tools };
  };

  /** Runs one of Relay's data tools for the worker; the answer is text. */
  const runDataTool = async (name: string, input: unknown) => {
    const tool = running?.dataTools.get(name);
    if (!tool) return `There is no tool named ${name}.`;
    try {
      // The worker doesn't validate: bounds and defaults apply here.
      const parsed = z.object(tool.input).safeParse(input ?? {});
      if (!parsed.success) return `Error: ${z.prettifyError(parsed.error)}`;
      const result = await tool.run(parsed.data, CALLER);
      const text = result.ok
        ? (JSON.stringify(result.data) ?? 'null')
        : `Error: ${result.error}`;
      return text.length > DATA_TOOL_MAX
        ? `${text.slice(0, DATA_TOOL_MAX)}\n… (cut)`
        : text;
    } catch (error) {
      return `Error: ${error instanceof Error ? error.message : String(error)}`;
    }
  };

  const start = (job: Job) => {
    const conversation = repo.get(job.conversationId)!;
    updateTurn(job.turnId, (turn) => ({
      ...turn,
      state: 'running',
      startedAt: Date.now(),
    }));
    let prepared: { message: StartTurn; tools: McpToolDef[] };
    try {
      prepared = prepare(job, conversation);
    } catch (error) {
      const { error: text, reason } = failure(error);
      fail(job, text, reason);
      setImmediate(pump);
      return;
    }
    const { message, tools } = prepared;
    let child: UtilityProcess;
    try {
      child = utilityProcess.fork(
        path.join(__dirname, 'assistant-worker.cjs'),
        [],
        { serviceName: 'Relay Assistant' },
      );
    } catch {
      fail(job, "The Assistant couldn't start.");
      setImmediate(pump);
      return;
    }
    const timer = setTimeout(
      () => fail(job, 'The Assistant took too long.'),
      TURN_LIMIT,
    );
    running = {
      job,
      child,
      timer,
      model: message.endpoint.model,
      dataTools: new Map(tools.map((tool) => [tool.name, tool])),
    };
    const mine = () => running?.job.turnId === job.turnId;
    child.on('message', (reply: FromWorker) => {
      if (!mine()) return;
      switch (reply.type) {
        case 'step':
          updateTurn(job.turnId, (turn) => ({
            ...turn,
            steps: [...turn.steps, reply.text],
          }));
          break;
        case 'tool':
          void runDataTool(reply.name, reply.input).then((text) => {
            if (!mine()) return;
            try {
              child.postMessage({
                type: 'toolResult',
                callId: reply.callId,
                text,
              } satisfies ToWorker);
            } catch {
              // The worker is gone; its exit ends the turn.
            }
          });
          break;
        case 'done':
          answer(job, reply);
          break;
        case 'failed':
          fail(job, reply.error);
          break;
      }
    });
    child.on('exit', () => {
      if (mine()) fail(job, 'The Assistant stopped unexpectedly.');
    });
    try {
      child.postMessage(message);
    } catch {
      fail(job, "The Assistant couldn't start.");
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
  };

  onConversationsRemoved((ids) => {
    for (const id of ids) stopConversation(id);
  });

  // --- Commands -------------------------------------------------------------

  const sameOrigin = (a: TurnOrigin, b: TurnOrigin) =>
    a.kind === b.kind &&
    (a.kind === 'app' || (b.kind !== 'app' && a.ruleId === b.ruleId));

  /** Asks a recipe in a conversation; the same recipe already queued or running for the same origin is reused. */
  const askRecipe = (
    conversation: Conversation,
    recipe: Recipe,
    origin: TurnOrigin,
  ) => {
    const active = Object.values(turns()).find(
      (turn) =>
        turn.conversationId === conversation.id &&
        turn.recipeId === recipe.id &&
        // A rule's ask isn't folded into the user's turn: it needs its own review.
        sameOrigin(turn.origin, origin) &&
        (turn.state === 'queued' || turn.state === 'running'),
    );
    if (active) return active.id;
    const request = addMessage(conversation.id, {
      role: 'user',
      text: recipe.name,
      recipeId: recipe.id,
    });
    touch(conversation.id);
    conversationsChanged();
    return enqueue(conversation, request, recipe, origin);
  };

  const askText = (conversation: Conversation, text: string) => {
    const request = addMessage(conversation.id, { role: 'user', text });
    touch(conversation.id);
    conversationsChanged();
    return enqueue(conversation, request, null, { kind: 'app' });
  };

  const needRecipe = (id: string) => {
    const recipe = findRecipe(id);
    if (!recipe) throw new Error('That recipe no longer exists.');
    return recipe;
  };

  commands.handle('assistant.startConversation', (params) => {
    const recipe = params.recipeId ? needRecipe(params.recipeId) : null;
    const text = params.text?.trim();
    const conversation = createConversation({
      issueKey: params.issueKey,
      scope: params.scope,
      title:
        params.title ?? recipe?.name ?? (text ? titleFrom(text) : undefined),
      repos: params.repos,
      context:
        !params.issueKey && recipe?.reads.includes('code')
          ? ['code']
          : undefined,
      origin: params.origin,
    });
    const origin = params.origin ?? { kind: 'app' };
    const turnId = recipe
      ? askRecipe(conversation, recipe, origin)
      : text
        ? askText(conversation, text)
        : undefined;
    if (!turnId) conversationsChanged();
    return { conversationId: conversation.id, ...(turnId ? { turnId } : {}) };
  });

  commands.handle('assistant.send', ({ conversationId, text }) => {
    const conversation = repo.get(conversationId);
    if (!conversation) throw new Error('That conversation was deleted.');
    const words = text.trim();
    if (!words) throw new Error('Ask something first.');
    return { turnId: askText(conversation, words) };
  });

  commands.handle('assistant.runRecipe', (params) => {
    const recipe = needRecipe(params.recipeId);
    const origin = params.origin ?? { kind: 'app' };
    let conversation = params.conversationId
      ? repo.get(params.conversationId)
      : params.issueKey
        ? repo.latestForIssue(params.issueKey)
        : null;
    if (params.conversationId && !conversation) {
      throw new Error('That conversation was deleted.');
    }
    if (!conversation) {
      conversation = createConversation({
        issueKey: params.issueKey,
        scope: params.scope,
        title: params.issueKey ? undefined : recipe.name,
        repos: params.repos,
        context:
          !params.issueKey && recipe.reads.includes('code')
            ? ['code']
            : undefined,
        origin,
      });
    } else if (
      params.repos !== undefined &&
      JSON.stringify(params.repos) !== JSON.stringify(conversation.repos)
    ) {
      conversation = { ...conversation, repos: params.repos };
      repo.save(conversation);
    }
    const turnId = askRecipe(conversation, recipe, origin);
    return { conversationId: conversation.id, turnId };
  });

  commands.handle('assistant.stop', ({ conversationId }) => {
    stopConversation(conversationId);
  });

  commands.handle('assistant.regenerate', ({ messageId }) => {
    const answered = repo.message(messageId);
    if (!answered || answered.role !== 'assistant') {
      throw new Error('That answer was deleted.');
    }
    const conversation = repo.get(answered.conversationId);
    if (!conversation) throw new Error('That conversation was deleted.');
    const messages = repo.messages(conversation.id);
    const at = messages.findIndex((m) => m.id === messageId);
    const request = messages
      .slice(0, at)
      .reverse()
      .find((m) => m.role === 'user');
    if (!request) throw new Error('There’s no question to ask again.');
    const recipe = request.recipeId ? findRecipe(request.recipeId) : null;
    if (request.recipeId && !recipe) {
      throw new Error('That recipe no longer exists.');
    }
    return {
      turnId: enqueue(conversation, request, recipe, { kind: 'app' }, true),
    };
  });

  // The write and the draft's new state are one undo step, so undoing the
  // post takes the comment (or the field) back and the draft returns.
  commands.handle('assistant.applyDraft', ({ messageId, text }, { window }) => {
    const message = repo.message(messageId);
    const draft = message?.draft;
    // Already applied or discarded (two views asked at once).
    if (!message || !draft || draft.state !== 'draft') return;
    const conversation = repo.get(message.conversationId);
    const key = conversation?.issueKey;
    if (!key) throw new Error('This conversation has no issue to post to.');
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
      },
    };

    let plan: UndoPlan | null | undefined;
    let run: () => void;
    let touched: Topic[];
    switch (draft.target.kind) {
      case 'comment': {
        const params = { key, body: adf };
        const mutation = deps.mutations.issueCommentAdd;
        touched = mutationTopics('issueCommentAdd', params);
        plan = window ? mutation.undoable?.(params) : null;
        run = () => mutation.run(params);
        break;
      }
      case 'description':
      case 'field': {
        const params = {
          key,
          field:
            draft.target.kind === 'field'
              ? draft.target.fieldId
              : ('description' as const),
          value: adf,
        };
        const mutation = deps.mutations.issueSetField;
        touched = mutationTopics('issueSetField', params);
        plan = window ? mutation.undoable?.(params) : null;
        run = () => mutation.run(params);
        break;
      }
      default:
        throw new Error('A note has nowhere to go.');
    }
    touched = [...touched, topics.conversations()];

    if (plan) {
      const write = plan;
      const where =
        draft.target.kind === 'comment'
          ? `comment on ${key}`
          : draft.target.kind === 'field'
            ? `${draft.target.fieldName} of ${key}`
            : `description of ${key}`;
      const verb = draft.target.kind === 'comment' ? 'Post' : 'Save';
      deps.record(
        {
          label: `${verb} Assistant draft as ${where}`,
          done: `${verb === 'Post' ? 'Posted' : 'Saved'} ${where}`,
          capture: () => {
            const revertWrite = write.capture();
            const before = repo.message(messageId);
            return () => {
              revertWrite();
              if (before && repo.get(before.conversationId)) {
                repo.saveMessage(before);
              }
            };
          },
          apply: () => {
            write.apply();
            if (repo.message(messageId)) repo.saveMessage(applied);
          },
        },
        touched,
      );
    } else {
      run();
      repo.saveMessage(applied);
    }
    deps.changed(touched);
  });
}
