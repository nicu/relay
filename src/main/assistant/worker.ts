// The Assistant's utility process (forked by conversations.ts, built to
// .vite/build/assistant-worker.cjs). Takes one `turn`: settles which
// repositories to read (Auto), finds the issue's code in them (a skill that
// reads code stops there with `notFound` when none mentions it), then lets the
// model answer the conversation with the code tools and Relay's data tools
// (main runs them: `tool`). The turn is main's request: every step is told
// (`progress`), and how it ended is its answer; errors come back in words
// for the user. Cancelled (Stop, its time limit), its model call, code tools
// and data tools stop. Once it has answered (or on Stop) main tells `stop`:
// the worker kills its git and ripgrep and exits (main kills it if it hasn't
// after a moment). On ASSISTANT_CHANNEL.

import { createOpenAICompatible } from '@ai-sdk/openai-compatible';
import {
  APICallError,
  dynamicTool,
  isStepCount,
  jsonSchema,
  type JSONSchema7,
  type ModelMessage,
  streamText,
  type ToolSet,
} from 'ai';
import { holdToolsets } from './toolset-hold';
import { toolsetsWith } from '../../shared/toolsets';
import { cliModelName } from '../../shared/assistant-cli';
import { askCli, CliError } from './cli/ask';
import { askClaude, claudeError } from './claude';
import { codeSection, FINISH_NOW, type RepoCode } from './prompts';
import { parentPort, processEnd } from '../core/channel';
import type { ApprovalAnswer } from '../../shared/assistant';
import {
  ASSISTANT_CHANNEL,
  type AgentSession,
  type ApprovalAsk,
  type HistoryMessage,
  type ModelEndpoint,
  type PicturedOutput,
  type StartTurn,
  type TurnEnding,
  type TurnProgress,
  type TurnToolCall,
} from './protocol';
import { createCodeTools, findIssueCode } from './tools';
import { resolveRepos, type ResolvedRepos } from './tools/resolve';
import { stopAll, stopSignal } from './tools/run';
import { demoAllows, guardFetch } from '../demo/network';
import { plural } from '../../shared/format';

// Demo mode (src/main/demo/): a model on this machine only, as main allows.
if (process.env.RELAY_DEMO)
  globalThis.fetch = guardFetch(globalThis.fetch, demoAllows(['loopback']));

/**
 * Said to the model when the repositories weren't read for a plain
 * question: which are linked, so it never says it has no code.
 */
const codeOnDemandNote = (names: string[]) =>
  `Linked repositories: ${names.join(', ')}. No code was read for this question yet. Answer from Jira and Relay's tools; when the answer needs their code, call ask_for_repository and the user picks which to read. Never ask which repository in your answer: only ask_for_repository shows the user the choice.`;

/** A tool result kept for later turns (and shown with the answer) is cut to this. */
const KEPT_OUTPUT = 4000;
/** A tool result shown in the chat while the turn runs is cut to this. */
const SHOWN_OUTPUT = 4000;
/** How often the answer's new words go to main (store updates reach every window). */
const DELTA_MS = 100;

// One turn at a time: main stops the worker once its turn has ended.
let busy = false;
/** The running turn's answer, once it says how it ended. */
let endTurn: ((ending: TurnEnding) => void) | null = null;
/** The running turn's signal: aborted when it's cancelled or the worker stops. */
let turnSignal: AbortSignal = stopSignal;

const main = processEnd(
  ASSISTANT_CHANNEL,
  parentPort(process.parentPort),
  {
    turn: (turn, { signal }) => {
      if (busy) throw new Error('The Assistant is already answering.');
      busy = true;
      return new Promise<TurnEnding>((resolve) => {
        endTurn = resolve;
        void runTurn(turn, signal).finally(() => {
          busy = false;
          // Stopped before it could say how it ended.
          endTurn?.({ type: 'failed', error: 'Stopped.' });
          endTurn = null;
        });
      });
    },
  },
  {
    stop: () => {
      stopAll();
      process.exit(0);
    },
  },
);

const PROGRESS = new Set<string>(['step', 'delta', 'call', 'callEnd']);
/** Tells main what the turn is doing, or answers how it ended. */
const send = (message: TurnProgress | TurnEnding) => {
  if (PROGRESS.has(message.type)) {
    main.tell('progress', message as TurnProgress);
    return;
  }
  endTurn?.(message as TurnEnding);
  endTurn = null;
};

/**
 * Asks main to show what the agent asks in the chat; the user's answer.
 * Stopped, or main gone: no.
 */
async function askApproval(ask: ApprovalAsk): Promise<ApprovalAnswer> {
  if (turnSignal.aborted) return 'deny';
  try {
    return await main.request('approve', ask, { signal: turnSignal });
  } catch {
    return 'deny';
  }
}

/** Asks main to run one of Relay's data tools; the answer is text for the model, with any pictures it sees. */
async function askMain(
  name: string,
  input: unknown,
): Promise<string | PicturedOutput> {
  if (turnSignal.aborted) return 'Stopped.';
  try {
    const { text, images } = await main.request(
      'tool',
      { name, input },
      { signal: turnSignal },
    );
    // Pictures only come for a model that takes them (Claude's loop).
    return images?.length ? { kind: 'pictured', text, images } : text;
  } catch {
    // Stopped, or main is gone: the turn ends either way.
    return 'Stopped.';
  }
}

async function runTurn(turn: StartTurn, cancelled: AbortSignal) {
  const { endpoint, issueKey } = turn;
  // Set when the model asks for code (`ask_for_repository`).
  let wantsCode = false;
  // Main cancels it (Stop, its time limit) or the worker stops.
  const stopped = AbortSignal.any([stopSignal, cancelled]);
  turnSignal = stopped;
  try {
    let resolved: ResolvedRepos | null = null;
    let codeOnDemand = false;
    const found: RepoCode[] = [];
    // Its own signal, so asking for a repository can end the model's turn.
    const turnAbort = new AbortController();
    stopped.addEventListener('abort', () => turnAbort.abort(), { once: true });
    if (stopped.aborted) turnAbort.abort();
    if (turn.code) {
      send({
        type: 'step',
        text: issueKey
          ? `Looking for ${issueKey} in the repositories…`
          : 'Choosing repositories…',
      });
      resolved = await resolveRepos(
        turn.code,
        issueKey,
        stopped,
        turn.askWhenUnsure,
      );
      // Every candidate's key search came up empty: a skill that reads
      // code would only guess. A plain question answers without code
      // unless the model asks for it.
      if (resolved.unsure && !turn.requireChange && turn.askOnlyIfNeeded) {
        codeOnDemand = true;
        resolved = null;
      } else if (resolved.unsure) {
        send(
          turn.requireChange
            ? { type: 'notFound', searched: searchedNames(turn.code) }
            : { type: 'unsure' },
        );
        return;
      }
      if (!resolved) {
        // Answered without code, below.
      } else if (issueKey) {
        // Every repository's branch and commits at once.
        found.push(
          ...(await Promise.all(
            resolved.repos.map(async (repo) => ({
              name: repo.name,
              code: await findIssueCode(repo.path, issueKey),
            })),
          )),
        );
        send({ type: 'step', text: codeStep(issueKey, found) });
        if (
          turn.requireChange &&
          found.length > 0 &&
          found.every(({ code }) => !code)
        ) {
          send({ type: 'notFound', searched: searchedNames(turn.code) });
          return;
        }
      } else {
        for (const repo of resolved.repos) {
          found.push({ name: repo.name, code: null });
        }
      }
    }

    const files: string[] = [];
    const tools: ToolSet = {};
    // The tools that read the linked repositories, and asking for one. A
    // coding agent reads them with its own tools, working in the first.
    if (resolved && resolved.repos.length > 0 && !endpoint.cli) {
      const codeTools = createCodeTools(resolved.repos, (file) => {
        if (!files.includes(file)) files.push(file);
      });
      Object.assign(tools, codeTools);
    }
    if (codeOnDemand) {
      tools.ask_for_repository = dynamicTool({
        description:
          "Call only when answering needs the linked repositories' code (what the code does, a change, a file). The user picks which repository to read in a picker and the question is answered again with it; never ask them in words. Don't call it for anything Jira or Relay's tools answer (issues, comments, rules, worklogs, timesheet drafts).",
        inputSchema: jsonSchema({ type: 'object', properties: {} }),
        execute: () => {
          wantsCode = true;
          turnAbort.abort();
          return Promise.resolve('Asking the user which repository to read.');
        },
      });
    }
    for (const spec of turn.dataTools) {
      tools[spec.name] = dynamicTool({
        description: spec.description,
        inputSchema: jsonSchema(spec.inputSchema as JSONSchema7),
        // A change asks the user first; a coding agent asks itself (its
        // own permission prompt for the tool), so it isn't asked twice.
        execute: async (input) => {
          if (spec.asks && !endpoint.cli) {
            const said = await askApproval({
              asker: 'Relay',
              title: `Use ${spec.name.replace(/_/g, ' ')}`,
              detail: JSON.stringify(input ?? {}, null, 2),
              key: `relay:tool:${spec.name}`,
            });
            if (said === 'deny')
              return 'The user said no: this wasn’t done. Don’t try it again unless they ask.';
          }
          return askMain(spec.name, input);
        },
      });
    }

    // The toolsets it holds: those it starts with, and any it loads.
    const holding = holdToolsets(
      tools,
      turn.startToolsets,
      toolsetsWith(turn.dataTools),
    );

    const request =
      resolved && resolved.repos.length > 0
        ? `${turn.request}\n\n${codeSection(issueKey, found, resolved.note)}${endpoint.cli ? `\n\n${agentFolders(resolved.repos)}` : ''}`
        : codeOnDemand && turn.code
          ? `${turn.request}\n\n${codeOnDemandNote(searchedNames(turn.code))}`
          : turn.request;
    const modelName = endpoint.cli
      ? cliModelName(endpoint.cli.tool, endpoint.model)
      : endpoint.model;
    send({ type: 'step', text: `Asking ${modelName}…` });
    const hasTools = Object.keys(tools).length > 0;
    const askedAt = Date.now();
    let firstMs: number | undefined;
    const first = () => {
      firstMs ??= Date.now() - askedAt;
    };
    let toolMs = 0;
    const callMs = new Map<string, number>();
    // The words so far go to main at most every DELTA_MS.
    let pending = '';
    let reset = false;
    let flushTimer: ReturnType<typeof setTimeout> | null = null;
    const flush = () => {
      if (flushTimer) clearTimeout(flushTimer);
      flushTimer = null;
      if (!pending && !reset) return;
      send({ type: 'delta', text: pending, ...(reset ? { reset } : {}) });
      pending = '';
      reset = false;
    };
    // The words of a new model call replace what the last one said
    // before its tool calls.
    const newCall = (count: number) => {
      if (count <= 1) return;
      pending = '';
      reset = true;
      flush();
    };
    const addText = (text: string) => {
      first();
      pending += text;
      flushTimer ??= setTimeout(flush, DELTA_MS);
    };
    const callStarted = (
      id: string,
      name: string,
      input: unknown,
      said?: string,
    ) => {
      first();
      const label = said || describeCall(name, input);
      send({ type: 'step', text: label });
      send({ type: 'call', id, name, label, input });
    };
    const callEnded = (
      id: string,
      ms: number,
      output: unknown,
      failed: boolean,
    ) => {
      toolMs += ms;
      callMs.set(id, Math.round(ms));
      send({
        type: 'callEnd',
        id,
        ms: Math.round(ms),
        output: shown(output),
        ...(failed ? { failed } : {}),
      });
    };

    let answer: {
      text: string;
      toolCalls: TurnToolCall[];
      modelCalls: number;
    } | null;
    let session: AgentSession | undefined;
    if (endpoint.api === 'anthropic') {
      const asked = await askClaude({
        apiKey: endpoint.apiKey ?? '',
        model: endpoint.model,
        instructions: turn.instructions,
        history: turn.history,
        request,
        tools,
        active: holding.active,
        takeLoaded: holding.takeLoaded,
        maxSteps: turn.maxSteps,
        signal: turnAbort.signal,
        onCall: newCall,
        onText: addText,
        onToolStart: (call) => callStarted(call.id, call.name, call.input),
        onToolEnd: (call) =>
          callEnded(call.id, call.ms, call.output, call.failed === true),
      });
      flush();
      answer = asked && answered(asked);
    } else if (endpoint.cli) {
      const asked = await askCli({
        tool: endpoint.cli.tool,
        model: endpoint.model,
        instructions: turn.instructions,
        history: turn.history,
        request,
        tools,
        quietTools: turn.agent?.quietTools ?? [],
        ...(resolved?.repos[0] ? { cwd: resolved.repos[0].path } : {}),
        home: turn.agent?.home ?? 'chat',
        ...(turn.agent?.resume ? { resume: turn.agent.resume } : {}),
        maxSteps: turn.maxSteps,
        signal: turnAbort.signal,
        onCall: newCall,
        onText: addText,
        onToolStart: (call) =>
          callStarted(call.id, call.name, call.input, call.label),
        onToolEnd: (call) =>
          callEnded(call.id, call.ms, call.output, call.failed === true),
        approve: (ask) => askApproval(ask),
      });
      flush();
      session = asked?.session;
      answer = asked && answered(asked);
    } else {
      answer = await askCompatible();
    }
    // The model asked for code (main asks which repository), or the turn
    // was stopped.
    if (!answer || turnAbort.signal.aborted) {
      if (wantsCode && !stopped.aborted) send({ type: 'unsure' });
      return;
    }
    if (!answer.text) {
      send({ type: 'failed', error: `${modelName} gave no answer.` });
      return;
    }
    send({
      type: 'done',
      text: answer.text,
      files,
      repos: found.map(({ name, code }) => ({
        name,
        ...(code?.branch ? { branch: code.branch } : {}),
      })),
      commits: found.flatMap(({ code }) =>
        (code?.commits ?? []).map((line) => line.split(' ')[0]),
      ),
      changed: found.flatMap(({ name, code }) =>
        (code?.files ?? []).map((file) =>
          found.length > 1 ? `${name}/${file}` : file,
        ),
      ),
      resolution: resolved?.resolution,
      note: resolved?.note,
      toolCalls: answer.toolCalls,
      ...(firstMs !== undefined ? { firstMs } : {}),
      toolMs: Math.round(toolMs),
      modelCalls: answer.modelCalls,
      ...(session ? { session } : {}),
    });

    /** The OpenAI-compatible path: the AI SDK's tool loop. */
    async function askCompatible() {
      const model = createOpenAICompatible({
        name: 'assistant',
        baseURL: endpoint.baseUrl,
        apiKey: endpoint.apiKey || undefined,
      })(endpoint.model);
      const result = streamText({
        model,
        instructions: turn.instructions,
        messages: [
          ...historyMessages(turn.history),
          { role: 'user', content: request },
        ],
        ...(hasTools ? { tools } : {}),
        temperature: 0.2,
        abortSignal: turnAbort.signal,
        stopWhen: isStepCount(turn.maxSteps),
        // The last call may only write: a small model can keep reading.
        // Before it, the tools of the toolsets held so far.
        prepareStep: ({ stepNumber, messages }) =>
          hasTools && stepNumber === turn.maxSteps - 1
            ? {
                toolChoice: 'none',
                activeTools: [],
                messages: [...messages, { role: 'user', content: FINISH_NOW }],
              }
            : hasTools
              ? { activeTools: [...holding.active] }
              : undefined,
        onToolExecutionStart: ({ toolCall }) =>
          callStarted(toolCall.toolCallId, toolCall.toolName, toolCall.input),
        onToolExecutionEnd: ({ toolCall, toolExecutionMs, toolOutput }) => {
          const failed = toolOutput.type === 'tool-error';
          callEnded(
            toolCall.toolCallId,
            toolExecutionMs,
            failed ? String(toolOutput.error) : toolOutput.output,
            failed,
          );
        },
      });
      let modelCalls = 0;
      let streamError: unknown = null;
      for await (const part of result.fullStream) {
        if (part.type === 'start-step') {
          newCall(++modelCalls);
        } else if (part.type === 'text-delta' && part.text) {
          addText(part.text);
        } else if (part.type === 'error') {
          streamError = part.error;
        }
      }
      flush();
      // A stream that was aborted ends instead of throwing.
      if (turnAbort.signal.aborted) return null;
      if (streamError) throw streamError;
      const steps = await result.steps;
      return {
        text: (await result.text).trim(),
        toolCalls: steps.flatMap((step) =>
          step.toolResults.map((call) => ({
            id: call.toolCallId,
            name: call.toolName,
            input: call.input,
            output: keep(call.output),
            ...(callMs.has(call.toolCallId)
              ? { ms: callMs.get(call.toolCallId) }
              : {}),
          })),
        ),
        modelCalls,
      };
    }
  } catch (error) {
    // The model asked for code: main asks which repository, then runs the
    // turn again with it.
    if (wantsCode && !stopped.aborted) {
      send({ type: 'unsure' });
      return;
    }
    send({ type: 'failed', error: userError(error, endpoint) });
  }
}

/** The conversation so far as model messages; tool calls get ids again. */
function historyMessages(history: HistoryMessage[]): ModelMessage[] {
  const messages: ModelMessage[] = [];
  let index = 0;
  for (let i = 0; i < history.length; i++) {
    const item = history[i];
    if (item.role !== 'tool') {
      if (item.text.trim()) {
        messages.push({ role: item.role, content: item.text });
      }
      continue;
    }
    // Consecutive tool calls: one assistant message calling them, one tool
    // message with their results.
    const group: Extract<HistoryMessage, { role: 'tool' }>[] = [];
    while (i < history.length) {
      const next = history[i];
      if (next.role !== 'tool') break;
      group.push(next);
      i++;
    }
    i--;
    const ids = group.map(() => `history-${++index}`);
    messages.push({
      role: 'assistant',
      content: group.map((call, n) => ({
        type: 'tool-call',
        toolCallId: ids[n],
        toolName: call.name,
        input: call.input ?? {},
      })),
    });
    messages.push({
      role: 'tool',
      content: group.map((call, n) => ({
        type: 'tool-result',
        toolCallId: ids[n],
        toolName: call.name,
        output: { type: 'text', value: call.output },
      })),
    });
  }
  return messages;
}

/** Where a coding agent finds the repositories: it works in the first. */
function agentFolders(repos: { name: string; path: string }[]) {
  const [here, ...others] = repos;
  return [
    `You are working in ${here.name}, at ${here.path}: read its code and its git history with your own tools.`,
    ...others.map((repo) => `${repo.name} is at ${repo.path}.`),
  ].join('\n');
}

/** A tool's output as kept text. */
function keep(output: unknown) {
  const text =
    typeof output === 'string' ? output : (JSON.stringify(output) ?? '');
  return text.length > KEPT_OUTPUT
    ? `${text.slice(0, KEPT_OUTPUT)}\n… (cut)`
    : text;
}

/** What a provider's own loop (Claude's API, a CLI) answered, as the turn keeps it. */
function answered(asked: {
  text: string;
  calls: {
    id: string;
    name: string;
    input: unknown;
    output: unknown;
    ms: number;
  }[];
  modelCalls: number;
}) {
  return {
    text: asked.text.trim(),
    toolCalls: asked.calls.map((call) => ({
      id: call.id,
      name: call.name,
      input: call.input,
      output: keep(call.output),
      ms: call.ms,
    })),
    modelCalls: asked.modelCalls,
  };
}

/** A tool's output as shown in the chat while the turn runs. */
function shown(output: unknown) {
  const text =
    typeof output === 'string' ? output : (JSON.stringify(output) ?? '');
  return text.length > SHOWN_OUTPUT
    ? `${text.slice(0, SHOWN_OUTPUT)}\n… (cut)`
    : text;
}

/** The repositories the key was looked for in: every candidate (Auto: all linked). */
function searchedNames(code: NonNullable<StartTurn['code']>) {
  return [...new Set(code.repos.map((repo) => repo.name))];
}

/** What the key search found, as a step. */
function codeStep(key: string, found: RepoCode[]) {
  if (found.length === 0) return 'No repository to read';
  const branches = found.flatMap(({ code }) =>
    code?.branch ? [code.branch] : [],
  );
  if (branches.length) return `Reading branch ${branches.join(', ')}`;
  const commits = found.reduce(
    (sum, { code }) => sum + (code?.commits.length ?? 0),
    0,
  );
  return commits
    ? `Reading ${plural(commits, 'commit')} for ${key}`
    : `No branch or commit mentions ${key}`;
}

/** A tool call as a step: "Reading src/foo.ts". */
function describeCall(tool: string, input: unknown) {
  const args = (input ?? {}) as Record<string, unknown>;
  const arg = (...names: string[]) => {
    for (const name of names) {
      const value = args[name];
      if (typeof value === 'string' && value.trim()) return value.trim();
    }
    return null;
  };
  const path = arg('path', 'file', 'dir', 'directory');
  const base = path ? path.split('/').pop() : null;
  switch (tool) {
    case 'read_file':
      return path ? `Reading ${path}` : 'Reading a file';
    case 'list_files':
      return path ? `Listing ${path}` : 'Listing files';
    case 'search': {
      const query = arg('pattern', 'query', 'text');
      return query ? `Searching for ${query}` : 'Searching the code';
    }
    case 'outline':
      return base ? `Outline of ${base}` : 'Outlining a file';
    case 'git_log':
      return path ? `History of ${path}` : 'Reading the history';
    case 'git_show': {
      const ref = arg('rev', 'ref', 'commit', 'sha');
      return ref ? `Reading commit ${ref.slice(0, 7)}` : 'Reading a commit';
    }
    case 'git_diff':
      return path ? `Changes to ${path}` : 'Reading the changes';
    case 'get_issue': {
      const key = arg('key');
      return key ? `Reading ${key}` : 'Reading an issue';
    }
    case 'get_issue_comments': {
      const key = arg('key');
      return key ? `Reading the comments on ${key}` : 'Reading comments';
    }
    case 'search_issues': {
      const text = arg('text');
      return text ? `Searching issues for ${text}` : 'Searching issues';
    }
    case 'list_comments': {
      const by = arg('author');
      const named = arg('mentions');
      return by
        ? `Reading comments by ${by}`
        : named
          ? `Reading comments mentioning ${named}`
          : 'Reading comments';
    }
    case 'list_epic_issues': {
      const key = arg('key');
      return key ? `Listing the issues in ${key}` : 'Listing an epic’s issues';
    }
    case 'search_jira':
      return 'Running a JQL search';
    case 'list_issues':
      return 'Listing issues';
    case 'get_worklogs':
      return 'Reading worklogs';
    case 'get_activity':
      return 'Reading your activity';
    case 'get_timesheet_drafts':
      return 'Reading timesheet drafts';
    case 'generate_timesheet_drafts':
      return 'Making timesheet drafts';
    case 'add_timesheet_drafts':
      return 'Adding timesheet drafts';
    case 'discard_timesheet_drafts':
      return 'Discarding timesheet drafts';
    case 'create_issue_draft': {
      const summary = arg('summary');
      return summary ? `Drafting “${summary}”` : 'Drafting an issue';
    }
    case 'set_fields': {
      const key = arg('key');
      return key ? `Setting fields of ${key}` : 'Setting fields';
    }
    case 'list_issue_drafts':
      return 'Reading the issue drafts';
    case 'publish_issue_drafts':
      return 'Publishing issue drafts';
    case 'discard_issue_drafts':
      return 'Discarding issue drafts';
    case 'list_rules':
    case 'get_rule':
      return 'Reading the rules';
    case 'find_status': {
      const query = arg('query');
      return query ? `Looking for status ${query}` : 'Looking for a status';
    }
    case 'draft_rule':
      return 'Drafting a rule';
    case 'check_rule':
      return 'Checking the rule against the others';
    case 'propose_rule':
      return 'Proposing the rule';
    default:
      return `Using ${tool.replace(/_/g, ' ')}`;
  }
}

const UNREACHABLE = new Set([
  'ECONNREFUSED',
  'ENOTFOUND',
  'EHOSTUNREACH',
  'ECONNRESET',
  'ETIMEDOUT',
  'EAI_AGAIN',
  'UND_ERR_CONNECT_TIMEOUT',
]);

/** An error in words for the user. */
function userError(error: unknown, endpoint: ModelEndpoint) {
  if (error instanceof CliError) return error.message;
  if (endpoint.api === 'anthropic') {
    const said = claudeError(error, endpoint.model);
    if (said) return said;
  }
  const chain = causes(error);
  const call = chain.find((item) => APICallError.isInstance(item));
  if (call?.statusCode === 401 || call?.statusCode === 403) {
    return endpoint.apiKey
      ? `The model at ${endpoint.baseUrl} refused the API key. Check it in Settings › Model.`
      : 'The endpoint needs an API key: add one in Settings › Model.';
  }
  if (call?.statusCode === 404) {
    const where = URL.parse(call.url)?.pathname ?? 'that path';
    return `${endpoint.baseUrl} has nothing at ${where}, or no model named ${endpoint.model}. Check the endpoint (OpenAI-compatible ones usually end in /v1) and the model’s name in Settings › Model.`;
  }
  const unreachable = chain.some((item) => {
    const code = (item as { code?: unknown }).code;
    return (
      (typeof code === 'string' && UNREACHABLE.has(code)) ||
      (item instanceof Error && item.message === 'fetch failed')
    );
  });
  if (unreachable || (call && call.statusCode === undefined)) {
    return `Can’t reach the model at ${endpoint.baseUrl}. Is it running?`;
  }
  if (call) return `The model answered with an error: ${shorten(call.message)}`;
  return error instanceof Error ? shorten(error.message) : 'Something failed.';
}

/** The error and what it wraps (causes, a retry's errors). */
function causes(error: unknown) {
  const found: unknown[] = [];
  const visit = (item: unknown) => {
    if (!item || found.includes(item) || found.length > 20) return;
    found.push(item);
    if (typeof item !== 'object') return;
    const { cause, lastError, errors } = item as {
      cause?: unknown;
      lastError?: unknown;
      errors?: unknown;
    };
    visit(cause);
    visit(lastError);
    if (Array.isArray(errors)) errors.forEach(visit);
  };
  visit(error);
  return found;
}

const shorten = (text: string) =>
  text.length > 200 ? `${text.slice(0, 200)}…` : text;
