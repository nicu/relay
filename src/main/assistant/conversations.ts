// Conversations with the Assistant (docs/assistant.md › Conversations):
// store `assistant.turns`; `assistant.startConversation`, `assistant.send`,
// `assistant.runRecipe`, `assistant.stop`, `assistant.regenerate`,
// `assistant.applyDraft`, and the repository question's answers. Turns
// queue and run one at a time, each in its own
// utility process (worker.ts); what they write is stored in `conversations`
// / `conversation_messages`. Rules run recipes headless through
// `assistant.runRecipe` and watch `assistant.turns` for theirs finishing.

import { issueTypeKind } from '../../shared/workflow';
import { isDraftIssueKey } from '../../shared/new-issue';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { utilityProcess, type UtilityProcess } from 'electron';
import { z } from 'zod';
import {
  ANY_PROJECT,
  assistantSetUp,
  endpointUrl,
  fixedEndpoint,
  providerBaseUrl,
  type AssistantTurn,
  type DraftBasis,
  type RepoChoice,
  type TurnOrigin,
} from '../../shared/assistant';
import {
  defaultIssueContext,
  notFoundText,
  type Conversation,
  type ConversationMessage,
  type ConversationScope,
  type ContextPart,
  type MessageDraft,
  type MessageRule,
  type RepoAnswer,
  type RepoQuestion,
} from '../../shared/conversations';
import { answerComment } from '../../shared/conversation-place';
import { mutationTopics } from '../../shared/data/mutations';
import { topics, type Topic } from '../../shared/data/topics';
import { markdownAdf } from '../../shared/markdown-adf';
import type { FieldTarget } from '../../shared/field-suggestions';
import {
  resolveTarget,
  type DraftTarget,
  type Recipe,
} from '../../shared/recipes';
import type { RichTextField } from '../../shared/rich-fields';
import type { Preferences } from '../../shared/settings';
import { adfToEditor, editorToAdf } from '../../shared/rich-text';
import type { AppContext } from '../core/context';
import {
  createWrite,
  type Mutations,
  type RecordUndo,
} from '../data/mutations';
import type { Queries } from '../data/queries';
import type { UndoPlan } from '../data/undo';
import {
  createConversationsRepository,
  onConversationsRemoved,
} from '../db/conversations';
import { transaction } from '../db/database';
import type { McpCaller, McpToolDef, McpToolset } from '../mcp/types';
import { gatherIssueContext, gatherRuleContext } from './context';
import {
  fieldRequest,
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
import {
  questionCandidates,
  repoCandidates,
  type RepoIssue,
} from './repositories';
import { lean } from './lean';
import { assistantRuleTools, RULE_TOOL_PREFIX } from './rule-tools';
import { apiKeySecret } from './settings';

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
const DATA_TOOL_MAX = 16_000;

/**
 * Earlier tool results replayed to the model, newest kept: each is re-read
 * on every step of every later turn, which a local model pays for.
 */
const HISTORY_TOOLS = 4;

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
  'recipes_list',
  'chats_list',
  'chats_get',
]);

/**
 * Write tools a conversation never gets even with write access: rules are
 * its own (`rules_propose`'s card), tabs are app plumbing.
 */
/**
 * Every issue's chat makes issue drafts from it (follow-ups, a split) and
 * fills them; a draft's own chat fills itself the same way. On a draft
 * these run at once, change nothing in Jira and need no approval; on any
 * other issue the field tools follow Settings › Assistant › Changes.
 */
const DRAFT_TOOLS = new Set([
  'get_issue',
  'search_issues',
  'find_people',
  'create_issue_draft',
  'list_issue_drafts',
  'discard_issue_drafts',
  'set_field',
  'set_fields',
  'assign_issue',
  'add_comment',
]);

/**
 * Where a chat's issue drafts go: an issue's chat, the issue's project and
 * epic (an epic's chat, that epic); a general chat about an epic, that
 * epic; any other general chat, nowhere in particular.
 */
interface DraftHome {
  project: string;
  epic?: string;
}

/** `create_issue_draft` with the chat's project and epic unless given. */
const withDraftHome = (
  tools: McpToolDef[],
  home: DraftHome | null,
): McpToolDef[] =>
  home
    ? tools.map((tool) =>
        tool.name !== 'create_issue_draft'
          ? tool
          : {
              ...tool,
              run: (args, caller) =>
                tool.run(
                  {
                    project: home.project,
                    ...(home.epic ? { epic: home.epic } : {}),
                    ...(args as object),
                  },
                  caller,
                ),
            },
      )
    : tools;

/** The chat's draft home, in its instructions. */
const draftHomeText = (home: DraftHome | null) =>
  home
    ? `# Drafts here\nIssue drafts made in this chat go in project ${home.project}${home.epic ? `, epic ${home.epic}` : ''} (create_issue_draft fills that in), unless the user says otherwise.`
    : "# Drafts here\nIssue drafts made in this chat go in no epic unless the user names one; ask which project when it isn't clear.";

const WRITE_TOOLS_LEFT_OUT = (name: string) =>
  name.startsWith(RULE_TOOL_PREFIX) ||
  name.startsWith('tabs_') ||
  name.startsWith('recipes_') ||
  name.startsWith('chats_');

/**
 * The Assistant as an MCP caller, by Settings › Assistant › Changes:
 * read-only by default (write tools refuse; drafts, being local, run);
 * with Read & write its writes wait for approval when Ask before changes
 * is on, whatever the MCP server's own mode.
 */
const callerOf = (prefs: Preferences): McpCaller => ({
  client: {
    id: 'relay-assistant',
    kind: 'other',
    label: 'Relay Assistant',
    access: prefs.assistantAccess,
    createdAt: 0,
    lastUsedAt: null,
    reportedName: null,
    reportedVersion: null,
  },
  canWrite: prefs.assistantAccess === 'read-write',
  local: { askFirst: prefs.assistantAskBeforeWrite },
});

/**
 * Model calls a turn may make, the last one without tools: a recipe reads
 * code for a while (Testing instructions, Description from code); a
 * question mostly needs a few reads, fewer still with no code to read.
 */
const stepLimit = (recipe: boolean, code: boolean) =>
  recipe ? 12 : code ? 8 : 5;

/** A turn that can't start, with why in words for the user (and what fixes it). */
class TurnError extends Error {
  constructor(
    message: string,
    readonly reason?: AssistantTurn['reason'],
  ) {
    super(message);
  }
}

/** A turn that needs code and no repository is linked: ask for one. */
class RepoMissing extends Error {
  constructor(readonly projectKey: string) {
    super('No repository is linked.');
  }
}

/** Whether a recipe reads code (or only makes sense with it). */
const recipeReadsCode = (recipe: Recipe) =>
  recipe.reads.includes('code') || recipe.needsCode === true;

/** Whether a conversation's repositories were answered "without code". */
const withoutCode = (repos: RepoChoice) =>
  Array.isArray(repos) && repos.length === 0;

/** A queued turn: the request it answers, and how. */
interface Job {
  turnId: string;
  conversationId: string;
  /** The user message it answers. */
  requestId: string;
  recipe: Recipe | null;
  /**
   * Without a recipe, where the answer goes as a draft (✦ Generate for a
   * field no recipe writes); none: a plain answer.
   */
  target?: DraftTarget;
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
  /** What of Jira the turn was given, for the answer's basis. */
  read: Pick<DraftBasis, 'comments' | 'reads'>;
  /** The rule `rules_propose` put on the answer (the last call's). */
  proposal?: MessageRule;
}

/** A title from the first words asked. */
function titleFrom(text: string) {
  const flat = text.replace(/\s+/g, ' ').trim();
  return flat.length > 60 ? `${flat.slice(0, 60).trimEnd()}…` : flat;
}

/** A general conversation's title from its scope. */
function scopeTitle(scope: ConversationScope | undefined): string {
  if (scope && 'since' in scope && scope.since === 'week') {
    return `${scopeTitle({ ...scope, since: undefined })} · This week`;
  }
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
    case 'rule':
      return 'About a rule';
    default:
      return 'New conversation';
  }
}

/** Whether a draft target writes to this field. */
function writesTo(target: DraftTarget, field: FieldTarget) {
  return field === 'description'
    ? target.kind === 'description'
    : target.kind === 'field' && target.fieldId === field;
}

/** Where a field's text goes, on the issue's fields; null: no such field. */
function fieldTarget(
  field: FieldTarget,
  fields: readonly RichTextField[],
): DraftTarget | null {
  if (field === 'description') return { kind: 'description' };
  const found = fields.find((f) => f.id === field);
  return found
    ? { kind: 'field', fieldId: found.id, fieldName: found.name }
    : null;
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
  const write = createWrite(deps.mutations, deps.record, deps.changed);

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
  /** Preference `useCode`, and whether any repository is linked. */
  const codeDefaults = (): [boolean, boolean] => {
    const prefs = stores.get('app.preferences');
    return [prefs.useCode, prefs.repositories.length > 0];
  };
  const findRecipe = (id: string | undefined) =>
    id ? (recipes().find((recipe) => recipe.id === id) ?? null) : null;

  /**
   * The MCP server's tools a general conversation may call: its read ones
   * and the local ones (timesheet drafts) always, its write ones with
   * Settings › Assistant › Changes on Read & write; its rule tools are the
   * Assistant's own set (`ruleTools`).
   */
  const dataTools = () => {
    const writes =
      stores.get('app.preferences').assistantAccess === 'read-write';
    return deps.mcpTools
      .tools()
      .filter(
        (tool) =>
          (tool.mode !== 'write' ||
            (writes && !WRITE_TOOLS_LEFT_OUT(tool.name))) &&
          !DATA_TOOLS_LEFT_OUT.has(tool.name) &&
          !tool.name.startsWith(RULE_TOOL_PREFIX) &&
          (tool.available?.() ?? true),
      );
  };

  /**
   * The rule tools every conversation gets, code or not (docs/assistant.md
   * › Rule tools); `rules_propose` puts its card on the running turn.
   */
  const ruleTools = assistantRuleTools({
    commands,
    queries: deps.queries,
    mcpTools: deps.mcpTools,
    propose: (proposal) => {
      if (running) running.proposal = proposal;
    },
  });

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
      context:
        input.context ??
        (input.issueKey ? defaultIssueContext(...codeDefaults()) : []),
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

  // A handoff's note goes in the chat it left from, else the issue's
  // latest, else a chat made for it, so the record stays with the subject.
  commands.handle('agents.logHandoff', ({ conversationId, title, handoff }) => {
    const { issueKey, scope } = handoff.params;
    const conversation =
      (conversationId ? repo.get(conversationId) : null) ??
      (issueKey ? repo.latestForIssue(issueKey) : null) ??
      createConversation({ issueKey, scope, title });
    addMessage(conversation.id, {
      role: 'system',
      text: handoff.ask ?? '',
      handoff,
    });
    touch(conversation.id);
    conversationsChanged();
    return conversation.id;
  });

  // --- The queue ------------------------------------------------------------

  /** Queues a turn answering `request`; it runs when the ones before it end. */
  const enqueue = (
    conversation: Conversation,
    request: ConversationMessage,
    recipe: Recipe | null,
    origin: TurnOrigin,
    regenerate = false,
    target?: DraftTarget,
    /** A turn that waited on a repository question runs again under its id. */
    reuseId?: string,
  ): string => {
    const turnId = reuseId ?? randomUUID();
    const turn: AssistantTurn = {
      id: turnId,
      conversationId: conversation.id,
      ...(conversation.issueKey ? { issueKey: conversation.issueKey } : {}),
      ...(recipe ? { recipeId: recipe.id, recipeName: recipe.name } : {}),
      drafts:
        !!conversation.issueKey &&
        (recipe ? recipe.target.kind !== 'note' : !!target),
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
      ...(!recipe && target ? { target } : {}),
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
    const turn = turns()[job.turnId];
    if (!turn || (turn.state !== 'queued' && turn.state !== 'running')) return;
    if (!repo.get(job.conversationId)) {
      endTurn(job, { state: 'cancelled' });
      return;
    }
    const question: RepoQuestion = {
      kind,
      projectKey,
      ...(notFound
        ? { issueKey: notFound.issueKey, searched: notFound.searched }
        : {}),
      candidates: questionCandidates(
        kind,
        stores.get('app.preferences').repositories,
        lastPick(projectKey),
      ),
      paused: {
        turnId: job.turnId,
        requestId: job.requestId,
        ...(job.target ? { target: job.target } : {}),
        regenerate: job.regenerate,
      },
    };
    const message = addMessage(job.conversationId, {
      role: 'system',
      text: notFound
        ? notFoundText(notFound.issueKey, notFound.searched)
        : kind === 'missing'
          ? 'No repository linked'
          : 'Which repository?',
      repoQuestion: question,
    });
    touch(job.conversationId);
    conversationsChanged();
    endTurn(job, { state: 'waiting', messageId: message.id });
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
    // A named field is the issue's field of that name, else a comment.
    const target = !conversation.issueKey
      ? undefined
      : job.recipe
        ? resolveTarget(
            job.recipe.target,
            deps.queries.issueRichFields({ key: conversation.issueKey }).data,
          )
        : job.target;
    // A draft needs an issue to go to.
    const draft: MessageDraft | undefined =
      target && target.kind !== 'note' && conversation.issueKey
        ? { target, text: reply.text, state: 'draft' }
        : undefined;
    const { model, read, proposal } = running;
    const message = transaction(context.db, () => {
      for (const call of reply.toolCalls) {
        const at = turn.calls?.find((c) => c.id === call.id)?.at;
        addMessage(job.conversationId, {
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
      const written = addMessage(job.conversationId, {
        role: 'assistant',
        text: reply.text,
        ...(job.recipe ? { recipeId: job.recipe.id } : {}),
        ...(draft ? { draft } : {}),
        ...(proposal ? { rule: proposal } : {}),
        basis: {
          branch: reply.repos.find((r) => r.branch)?.branch,
          files: reply.files,
          ...(reply.repos.length ? { repos: reply.repos } : {}),
          ...(reply.resolution ? { resolution: reply.resolution } : {}),
          ...(reply.note ? { note: reply.note } : {}),
          ...(reply.commits.length ? { commits: reply.commits } : {}),
          ...(reply.changed.length ? { changed: reply.changed } : {}),
          ...read,
          model,
          ms: Date.now() - (turn.startedAt ?? turn.queuedAt),
          ...(reply.firstMs !== undefined ? { firstMs: reply.firstMs } : {}),
          toolMs: reply.toolMs,
          modelCalls: reply.modelCalls,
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
    // Requests of other turns still waiting (queued, or on a repository
    // question) aren't history yet.
    const waiting = new Set(queue.map((queued) => queued.requestId));
    for (const m of messages) {
      if (m.repoQuestion?.paused) waiting.add(m.repoQuestion.paused.requestId);
    }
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
      if (m.role === 'system') return [];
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
  ): { message: StartTurn; tools: McpToolDef[]; read: Running['read'] } => {
    const origin = turns()[job.turnId]?.origin ?? { kind: 'app' };
    const prefs = stores.get('app.preferences');
    const settings = prefs.assistant;
    if (!assistantSetUp(settings)) {
      throw new TurnError('Choose a model in Settings › Model.', 'no-model');
    }
    const apiKey = secrets.get(apiKeySecret(settings.provider)) ?? undefined;
    if (fixedEndpoint(settings.provider) && !apiKey) {
      throw new TurnError(
        `Add your ${settings.provider === 'anthropic' ? 'Claude' : 'OpenAI'} API key in Settings › Model.`,
        'no-model',
      );
    }
    const baseUrl = providerBaseUrl(settings).trim();
    const endpoint = endpointUrl(baseUrl, '', apiKey !== undefined);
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

    let instructions: (withCode: boolean) => string;
    let tools: McpToolDef[] = [];
    let repoIssue: RepoIssue | null = null;
    let read: Running['read'] = {};
    if (key) {
      const details = deps.queries.issueDetails({ key }).data;
      if (!details)
        throw new TurnError(`${key} isn't in Relay yet. Open it first.`);
      const issue = gatherIssueContext(deps.queries, key, parts);
      // Drafts made here go with this issue: its project and epic (an
      // epic's chat: the epic itself).
      const home: DraftHome = {
        project: details.issue.projectKey,
        epic:
          issueTypeKind(details.issue.type) === 'epic'
            ? key
            : details.issue.epic?.key,
      };
      instructions = (withCode) =>
        `${issueInstructions(issue, key, withCode)}\n\n${draftHomeText(home)}`;
      // Issue drafts: made from any issue's chat, a draft's own filled.
      tools = withDraftHome(
        dataTools().filter((tool) => DRAFT_TOOLS.has(tool.name)),
        home,
      );
      const reads = parts.filter(
        (part): part is NonNullable<DraftBasis['reads']>[number] =>
          part !== 'code',
      );
      read = {
        ...(issue?.comments.length ? { comments: issue.comments.length } : {}),
        ...(reads.length ? { reads } : {}),
      };
      repoIssue = { key, projectKey: details.issue.projectKey };
    } else {
      // A general chat about an epic makes its drafts in it.
      const scope = conversation.scope;
      const home: DraftHome | null =
        scope?.kind === 'epic'
          ? { project: projectOf(scope.key), epic: scope.key }
          : null;
      tools = withDraftHome(dataTools(), home);
      // A rule chat: the rule and its runs, read as the turn starts.
      const rule =
        scope?.kind === 'rule'
          ? gatherRuleContext(deps.queries, scope.id)
          : undefined;
      instructions = (withCode) =>
        `${generalInstructions(
          conversation.scope,
          withCode,
          stores.get('app.preferences').assistantAccess === 'read-write',
          rule,
        )}\n\n${draftHomeText(home)}`;
    }
    // Rules, with or without code.
    tools = [...tools, ...ruleTools];

    // A plain question in any chat, and a recipe that reads code in an
    // issue's chat or a general one about issues or an epic, reads the
    // linked repositories (preference `useCode`; any general chat with its
    // Code), unless a repository question was answered without code. Which
    // ones: the chat's pick, else the only one, else those whose code names
    // the issue, else it asks (the worker's `resolveRepos`).
    let code: StartTurn['code'] = null;
    const linked = new Set(prefs.repositories.map((r) => r.id));
    // Picked repositories no longer linked: Auto again.
    const choice: RepoChoice =
      Array.isArray(conversation.repos) &&
      conversation.repos.length > 0 &&
      !conversation.repos.some((id) => linked.has(id))
        ? 'auto'
        : conversation.repos;
    const project = repoIssue?.projectKey ?? scopeProject(conversation);
    const aboutIssues =
      !!repoIssue ||
      conversation.scope?.kind === 'issues' ||
      conversation.scope?.kind === 'epic';
    // A draft has no code yet: nothing names its key.
    const wantsCode =
      (!(key && isDraftIssueKey(key)) &&
        prefs.useCode &&
        (!recipe || (aboutIssues && recipeReadsCode(recipe)))) ||
      (!repoIssue && parts.includes('code'));
    if (wantsCode && !withoutCode(choice)) {
      if (prefs.repositories.length > 0) {
        code = repoCandidates(
          prefs.repositories,
          choice,
          prefs.projectRepos[project],
        );
      } else if (recipe && recipeReadsCode(recipe)) {
        // The user is asked; a rule's turn can't be, so it fails.
        if (origin.kind === 'app') throw new RepoMissing(project);
        throw new TurnError(
          'No repository is linked. Add one in Settings › Repositories.',
          'no-repo',
        );
      }
    }

    const message: StartTurn = {
      type: 'turn',
      endpoint: {
        api:
          settings.provider === 'anthropic' ? 'anthropic' : 'openai-compatible',
        baseUrl,
        model: settings.model.trim(),
        apiKey,
      },
      // Code tools only with repositories to read.
      instructions: instructions(code !== null),
      history: history(job, key),
      request:
        !recipe && job.target
          ? fieldRequest(request.text, job.target, key)
          : requestText(request, key),
      issueKey: key,
      code,
      // Only the user can be asked, and only about an issue's code: a
      // general chat (My work, an epic) reads every linked repository.
      askWhenUnsure: origin.kind === 'app' && code !== null && key !== null,
      // A plain question asks only once the model says it needs code.
      askOnlyIfNeeded: !recipe,
      // A recipe that reads code never runs on a guess: no change found,
      // the user is asked (`notFound`) or a rule's turn fails.
      requireChange:
        !!repoIssue && !!recipe && recipeReadsCode(recipe) && !!code,
      dataTools: tools.map(toolSpec),
      maxSteps: stepLimit(!!recipe, code !== null),
    };
    return { message, tools, read };
  };

  /** Runs one of Relay's data tools for the worker; the answer is text. */
  const runDataTool = async (name: string, input: unknown) => {
    const tool = running?.dataTools.get(name);
    if (!tool) return `There is no tool named ${name}.`;
    try {
      // The worker doesn't validate: bounds and defaults apply here.
      const parsed = z.object(tool.input).safeParse(input ?? {});
      if (!parsed.success) return `Error: ${z.prettifyError(parsed.error)}`;
      const result = await tool.run(
        parsed.data,
        callerOf(stores.get('app.preferences')),
      );
      // Lean: a local model re-reads every result on each step.
      const text = result.ok
        ? (JSON.stringify(lean(result.data)) ?? 'null')
        : `Error: ${result.error}`;
      return text.length > DATA_TOOL_MAX
        ? `${text.slice(0, DATA_TOOL_MAX)}\n… (cut)`
        : text;
    } catch (error) {
      return `Error: ${error instanceof Error ? error.message : String(error)}`;
    }
  };

  /**
   * A general chat's project, for its default pick: the one its scope's
   * issues (or epic) share, else `*`.
   */
  const scopeProject = (conversation: Conversation): string => {
    const scope = conversation.scope;
    const keys =
      scope?.kind === 'epic'
        ? [scope.key]
        : scope?.kind === 'issues'
          ? scope.keys
          : [];
    const projects = new Set(keys.map(projectOf));
    return projects.size === 1 ? [...projects][0] : ANY_PROJECT;
  };

  /** The project's last pick (`projectRepos`), to tick when asking. */
  const lastPick = (project: string): RepoChoice | undefined => {
    const last = stores.get('app.preferences').projectRepos[project];
    if (!last?.length) return undefined;
    return last.includes('all') ? 'all' : last;
  };

  /** The issue's project, as the app holds it or from its key. */
  const projectOf = (key: string) =>
    deps.queries.issueDetails({ key }).data?.issue.projectKey ??
    key.replace(/-\d+$/, '').toUpperCase();

  const start = (job: Job) => {
    const conversation = repo.get(job.conversationId)!;
    updateTurn(job.turnId, (turn) => ({
      ...turn,
      state: 'running',
      startedAt: Date.now(),
    }));
    let prepared: ReturnType<typeof prepare>;
    try {
      prepared = prepare(job, conversation);
    } catch (error) {
      if (error instanceof RepoMissing) {
        pause(job, 'missing', error.projectKey);
      } else {
        const { error: text, reason } = failure(error);
        fail(job, text, reason);
      }
      setImmediate(pump);
      return;
    }
    const { message, tools, read } = prepared;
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
      read,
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
        case 'delta':
          updateTurn(job.turnId, (turn) => ({
            ...turn,
            text: (reply.reset ? '' : (turn.text ?? '')) + reply.text,
            firstAt: turn.firstAt ?? Date.now(),
          }));
          break;
        case 'call':
          updateTurn(job.turnId, (turn) => ({
            ...turn,
            calls: [
              ...(turn.calls ?? []),
              {
                id: reply.id,
                name: reply.name,
                label: reply.label,
                input: reply.input,
                at: Date.now() - (turn.startedAt ?? turn.queuedAt),
              },
            ],
            firstAt: turn.firstAt ?? Date.now(),
          }));
          break;
        case 'callEnd':
          updateTurn(job.turnId, (turn) => ({
            ...turn,
            calls: (turn.calls ?? []).map((call) =>
              call.id === reply.id
                ? {
                    ...call,
                    output: reply.output,
                    ms: reply.ms,
                    ...(reply.failed ? { failed: true } : {}),
                  }
                : call,
            ),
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
        case 'unsure':
          pause(
            job,
            'ambiguous',
            conversation.issueKey
              ? projectOf(conversation.issueKey)
              : scopeProject(conversation),
          );
          break;
        case 'notFound': {
          const key = conversation.issueKey ?? '';
          // Only the user is asked; a rule's turn fails, so no draft is
          // offered for review.
          if (turns()[job.turnId]?.origin.kind === 'app') {
            pause(job, 'notFound', projectOf(key), {
              issueKey: key,
              searched: reply.searched,
            });
          } else {
            fail(job, `${notFoundText(key, reply.searched)}.`, 'no-change');
          }
          break;
        }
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
    // A turn waiting on a repository question won't run when it's answered.
    for (const turn of Object.values(turns())) {
      if (turn.conversationId === conversationId && turn.state === 'waiting') {
        updateTurn(turn.id, (t) => ({ ...t, state: 'cancelled' }));
      }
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
        // A general chat reads code only as Use code says, with a
        // repository linked.
        context:
          !params.issueKey &&
          recipe.reads.includes('code') &&
          codeDefaults().every(Boolean)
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
    // A field's text asked without a recipe drafts for that field again.
    const target = recipe ? undefined : answered.draft?.target;
    return {
      turnId: enqueue(
        conversation,
        request,
        recipe,
        { kind: 'app' },
        true,
        target,
      ),
    };
  });

  // ✦ Generate on a field's tab: the first recipe that writes that field
  // (and can run: one that needs code only with a repository linked), else
  // a plain request whose answer drafts for the field. Either way the
  // answer waits in the tab as a suggestion.
  commands.handle(
    'assistant.generateField',
    ({ issueKey, field, conversationId }) => {
      const fields = deps.queries.issueRichFields({ key: issueKey }).data;
      const target = fieldTarget(field, fields);
      if (!target) throw new Error(`${issueKey} has no such field.`);
      const name = target.kind === 'field' ? target.fieldName : 'description';
      const [, hasRepos] = codeDefaults();
      let conversation = conversationId
        ? repo.get(conversationId)
        : repo.latestForIssue(issueKey);
      if (conversationId && !conversation) {
        throw new Error('That conversation was deleted.');
      }
      if (conversation && conversation.issueKey !== issueKey) {
        throw new Error(`That conversation isn't about ${issueKey}.`);
      }
      conversation ??= createConversation({ issueKey });
      // A recipe that needs code only where the chat reads code.
      const readsCode =
        hasRepos &&
        stores.get('app.preferences').useCode &&
        !withoutCode(conversation.repos);
      const recipe = recipes().find(
        (r) =>
          r.scope === 'issue' &&
          (readsCode || !r.needsCode) &&
          writesTo(resolveTarget(r.target, fields), field),
      );
      if (recipe) {
        return {
          conversationId: conversation.id,
          turnId: askRecipe(conversation, recipe, { kind: 'app' }),
        };
      }
      // The same request already queued or running is that turn.
      const active = [...queue, running?.job].find(
        (job) =>
          job?.conversationId === conversation.id &&
          !job.recipe &&
          job.target &&
          writesTo(job.target, field) &&
          ['queued', 'running'].includes(turns()[job.turnId]?.state ?? ''),
      );
      if (active) {
        return { conversationId: conversation.id, turnId: active.turnId };
      }
      const request = addMessage(conversation.id, {
        role: 'user',
        text: `Write the ${name}`,
      });
      touch(conversation.id);
      conversationsChanged();
      return {
        conversationId: conversation.id,
        turnId: enqueue(
          conversation,
          request,
          null,
          { kind: 'app' },
          false,
          target,
        ),
      };
    },
  );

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
        appliedAt: Date.now(),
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

  // A plain answer as a comment, as it stands (a draft has its own way).
  commands.handle('assistant.postAnswer', ({ messageId }, { window }) => {
    const message = repo.message(messageId);
    const conversation = message && repo.get(message.conversationId);
    const comment = answerComment(message, conversation?.issueKey);
    if (comment) write('issueCommentAdd', comment, { record: !!window });
  });

  // --- Repository questions (docs/assistant.md › Repositories) --------------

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
    conversationsChanged();
    if (!paused) return;
    const state = turns()[paused.turnId]?.state;
    const request = repo.message(paused.requestId);
    // Stopped while it waited, or its question deleted: nothing runs.
    if ((state !== undefined && state !== 'waiting') || !request) return;
    const recipe = request.recipeId ? findRecipe(request.recipeId) : null;
    enqueue(
      next,
      request,
      recipe,
      { kind: 'app' },
      paused.regenerate,
      paused.target,
      paused.turnId,
    );
  };

  /**
   * Reads `repoIds` (or `all`) in the question's conversation, and makes
   * the pick its project's default for the next question.
   */
  const answerRepos = async (messageId: string, repoIds: string[] | 'all') => {
    const { question } = findQuestion(messageId);
    const prefs = stores.get('app.preferences');
    const ids =
      repoIds === 'all'
        ? 'all'
        : [...new Set(repoIds)].filter((id) =>
            prefs.repositories.some((r) => r.id === id),
          );
    if (ids !== 'all' && ids.length === 0)
      throw new Error('Pick a repository first.');
    await commands.run('settings.set', {
      key: 'projectRepos',
      value: {
        ...prefs.projectRepos,
        [question.projectKey]: ids === 'all' ? ['all'] : ids,
      },
    });
    settle(
      messageId,
      ids === 'all' ? { kind: 'all' } : { kind: 'repos', repoIds: ids },
      ids,
    );
  };

  commands.handle('assistant.answerRepoQuestion', ({ messageId, repoIds }) =>
    answerRepos(messageId, repoIds),
  );

  commands.handle('assistant.answerWithoutCode', ({ messageId }) => {
    settle(messageId, { kind: 'withoutCode' }, []);
  });

  commands.handle('assistant.skipRepoQuestion', ({ messageId }) => {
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
    if (paused && turns()[paused.turnId]?.state === 'waiting') {
      updateTurn(paused.turnId, (t) => ({
        ...t,
        state: 'cancelled',
        endedAt: Date.now(),
      }));
    }
    conversationsChanged();
  });

  // A change not found, looked for again in the same repositories (a branch
  // pushed since): the question goes, and comes back if there's still none.
  commands.handle('assistant.retryRepoQuestion', ({ messageId }) => {
    const { message, question, conversation } = findQuestion(messageId);
    const { paused } = question;
    if (question.answer || !paused) return;
    const state = turns()[paused.turnId]?.state;
    if (state === 'queued' || state === 'running') return;
    const request = repo.message(paused.requestId);
    if (!request) throw new Error('The question it answers was deleted.');
    repo.removeMessage(message.id);
    conversationsChanged();
    enqueue(
      conversation,
      request,
      request.recipeId ? findRecipe(request.recipeId) : null,
      { kind: 'app' },
      paused.regenerate,
      paused.target,
      paused.turnId,
    );
  });

  // A folder linked from the question, then read.
  commands.handle('assistant.linkRepoForQuestion', async ({ messageId }) => {
    const added = await commands.run('assistant.addRepository', undefined);
    if (!added) return;
    await answerRepos(messageId, [added.id]);
  });

  // Asks again; the chat keeps reading what it read until it's answered.
  commands.handle('assistant.changeRepoAnswer', ({ messageId }) => {
    const { message, question } = findQuestion(messageId);
    if (!question.answer) return;
    const { answer: _answer, answeredAt: _at, ...open } = question;
    const prefs = stores.get('app.preferences');
    repo.saveMessage({
      ...message,
      repoQuestion: {
        ...open,
        // Offered afresh: repositories linked since count.
        candidates: questionCandidates(
          question.kind,
          prefs.repositories,
          lastPick(question.projectKey),
        ),
      },
    });
    conversationsChanged();
  });
}
