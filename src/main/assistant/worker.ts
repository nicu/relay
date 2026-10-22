// The Assistant's utility process (forked by conversations.ts, built to
// .vite/build/assistant-worker.cjs). Takes one `turn`: settles which
// repositories to read (Auto), finds the issue's code in them (a recipe that
// reads code stops there with `notFound` when none mentions it), then lets the
// model answer the conversation with the code tools and Relay's data tools
// (run by main over `tool` / `toolResult`). Every step is reported; errors
// come back in words for the user. Once it has answered (or on stop) main
// sends `stop`: the worker kills its git and ripgrep and exits (main kills
// it if it hasn't after a moment).

import { createOpenAICompatible } from '@ai-sdk/openai-compatible';
import {
  APICallError,
  dynamicTool,
  generateText,
  isStepCount,
  jsonSchema,
  type JSONSchema7,
  type ModelMessage,
  type ToolSet,
} from 'ai';
import { codeSection, FINISH_NOW, type RepoCode } from './prompts';
import type {
  FromWorker,
  HistoryMessage,
  ModelEndpoint,
  StartTurn,
  ToWorker,
  TurnToolCall,
} from './protocol';
import { createCodeTools, findIssueCode } from './tools';
import { resolveRepos, type ResolvedRepos } from './tools/resolve';
import { stopAll, stopSignal } from './tools/run';

/** Model calls per turn: reading turns, then the answer. */
const MAX_STEPS = 12;
/**
 * Said to the model when the repositories weren't read for a plain
 * question: which are linked, so it never says it has no code.
 */
const codeOnDemandNote = (names: string[]) =>
  `Linked repositories: ${names.join(', ')}. No code was read for this question yet. Answer from Jira and Relay's tools; when the answer needs their code, call ask_for_repository and the user picks which to read.`;

/** A tool result kept for later turns is cut to this. */
const KEPT_OUTPUT = 6000;

const port = process.parentPort;
const send = (message: FromWorker) => port.postMessage(message);

/** Data tool calls waiting for main's answer, by call id. */
const waiting = new Map<string, (text: string) => void>();
let calls = 0;

let started = false;
port.on('message', (event) => {
  const message = event.data as ToWorker;
  if (message.type === 'stop') {
    stopAll();
    process.exit(0);
  }
  if (message.type === 'toolResult') {
    waiting.get(message.callId)?.(message.text);
    waiting.delete(message.callId);
  }
  if (message.type === 'turn' && !started) {
    started = true;
    void runTurn(message);
  }
});

/** Asks main to run one of Relay's data tools; the answer is text for the model. */
function askMain(name: string, input: unknown): Promise<string> {
  const callId = `call-${++calls}`;
  return new Promise((resolve) => {
    if (stopSignal.aborted) return resolve('Stopped.');
    waiting.set(callId, resolve);
    send({ type: 'tool', callId, name, input });
  });
}

async function runTurn(turn: StartTurn) {
  const { endpoint, issueKey } = turn;
  // Set when the model asks for code (`ask_for_repository`).
  let wantsCode = false;
  try {
    let resolved: ResolvedRepos | null = null;
    let codeOnDemand = false;
    const found: RepoCode[] = [];
    // Its own signal, so asking for a repository can end the model's turn.
    const turnAbort = new AbortController();
    stopSignal.addEventListener('abort', () => turnAbort.abort(), {
      once: true,
    });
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
        stopSignal,
        turn.askWhenUnsure,
      );
      // Every candidate's key search came up empty: a recipe that reads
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
        for (const repo of resolved.repos) {
          found.push({
            name: repo.name,
            code: await findIssueCode(repo.path, issueKey),
          });
        }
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
    if (resolved && resolved.repos.length > 0) {
      Object.assign(
        tools,
        createCodeTools(resolved.repos, (file) => {
          if (!files.includes(file)) files.push(file);
        }),
      );
    }
    if (codeOnDemand) {
      tools.ask_for_repository = dynamicTool({
        description:
          "Call only when answering needs the linked repositories' code (what the code does, a change, a file). The user is asked which repository to read and the question is answered again with it. Don't call it for anything Jira or Relay's tools answer (issues, comments, rules).",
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
        execute: (input) => askMain(spec.name, input),
      });
    }

    const request =
      resolved && resolved.repos.length > 0
        ? `${turn.request}\n\n${codeSection(issueKey, found, resolved.note)}`
        : codeOnDemand && turn.code
          ? `${turn.request}\n\n${codeOnDemandNote(searchedNames(turn.code))}`
          : turn.request;
    const provider = createOpenAICompatible({
      name: 'assistant',
      baseURL: endpoint.baseUrl,
      apiKey: endpoint.apiKey || undefined,
    });
    send({ type: 'step', text: `Asking ${endpoint.model}…` });
    const hasTools = Object.keys(tools).length > 0;
    const result = await generateText({
      model: provider(endpoint.model),
      instructions: turn.instructions,
      messages: [
        ...historyMessages(turn.history),
        { role: 'user', content: request },
      ],
      ...(hasTools ? { tools } : {}),
      temperature: 0.2,
      abortSignal: turnAbort.signal,
      stopWhen: isStepCount(MAX_STEPS),
      // The last call may only write: a small model can keep reading.
      prepareStep: ({ stepNumber, messages }) =>
        hasTools && stepNumber === MAX_STEPS - 1
          ? {
              toolChoice: 'none',
              activeTools: [],
              messages: [...messages, { role: 'user', content: FINISH_NOW }],
            }
          : undefined,
      onToolExecutionStart: ({ toolCall }) => {
        send({
          type: 'step',
          text: describeCall(toolCall.toolName, toolCall.input),
        });
      },
    });
    const text = result.text.trim();
    if (!text) {
      send({ type: 'failed', error: `${endpoint.model} gave no answer.` });
      return;
    }
    const toolCalls: TurnToolCall[] = result.steps.flatMap((step) =>
      step.toolResults.map((call) => ({
        name: call.toolName,
        input: call.input,
        output: keep(call.output),
      })),
    );
    send({
      type: 'done',
      text,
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
      toolCalls,
    });
  } catch (error) {
    // The model asked for code: main asks which repository, then runs the
    // turn again with it.
    if (wantsCode && !stopSignal.aborted) {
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

/** A tool's output as kept text. */
function keep(output: unknown) {
  const text =
    typeof output === 'string' ? output : (JSON.stringify(output) ?? '');
  return text.length > KEPT_OUTPUT
    ? `${text.slice(0, KEPT_OUTPUT)}\n… (cut)`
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
    case 'search_issues': {
      const text = arg('text');
      return text ? `Searching issues for ${text}` : 'Searching issues';
    }
    case 'jql_search':
      return 'Running a JQL search';
    case 'list_issues':
      return 'Listing issues';
    case 'get_worklogs':
      return 'Reading worklogs';
    case 'rules_list':
    case 'rules_get':
      return 'Reading the rules';
    case 'rules_find_status': {
      const query = arg('query');
      return query ? `Looking for status ${query}` : 'Looking for a status';
    }
    case 'rules_draft':
      return 'Drafting a rule';
    case 'rules_check':
      return 'Checking the rule against the others';
    case 'rules_propose':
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
  const chain = causes(error);
  const call = chain.find((item) => APICallError.isInstance(item));
  if (call?.statusCode === 401 || call?.statusCode === 403) {
    return endpoint.apiKey
      ? `The model at ${endpoint.baseUrl} refused the API key. Check it in Settings › Model.`
      : 'The endpoint needs an API key — add one in Settings › Model.';
  }
  if (call?.statusCode === 404) {
    const where = URL.parse(call.url)?.pathname ?? 'that path';
    return `${endpoint.baseUrl} has nothing at ${where}, or no model named ${endpoint.model}. Check the endpoint (OpenAI-compatible ones usually end in /v1) and the model's name in Settings › Model.`;
  }
  const unreachable = chain.some((item) => {
    const code = (item as { code?: unknown }).code;
    return (
      (typeof code === 'string' && UNREACHABLE.has(code)) ||
      (item instanceof Error && item.message === 'fetch failed')
    );
  });
  if (unreachable || (call && call.statusCode === undefined)) {
    return `Can't reach the model at ${endpoint.baseUrl}. Is it running?`;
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

const plural = (count: number, word: string) =>
  `${count} ${word}${count === 1 ? '' : 's'}`;
