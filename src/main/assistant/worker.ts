// The Assistant's utility process (forked by runner.ts, built to
// .vite/build/assistant-worker.cjs). Takes one `start`, finds the issue's
// code, lets the model read more through the code tools, and answers with
// the draft. Every step is reported; errors come back in words for the user.
// Once it has answered (or on cancel) main sends `stop`: the worker kills its
// git and ripgrep and exits (main kills it if it hasn't after a moment).

import { createOpenAICompatible } from '@ai-sdk/openai-compatible';
import { APICallError, generateText, isStepCount } from 'ai';
import { FINISH_NOW, issuePrompt, systemPrompt } from './prompts';
import type {
  FromWorker,
  ModelEndpoint,
  StartWorker,
  ToWorker,
} from './protocol';
import { createCodeTools, findIssueCode } from './tools';
import { stopAll, stopSignal } from './tools/run';

/** Model calls per run: reading turns, then the answer. */
const MAX_STEPS = 12;

const port = process.parentPort;
const send = (message: FromWorker) => port.postMessage(message);

let started = false;
port.on('message', (event) => {
  const message = event.data as ToWorker;
  if (message.type === 'stop') {
    stopAll();
    process.exit(0);
  }
  if (message.type === 'start' && !started) {
    started = true;
    void run(message);
  }
});

async function run({ job, issue, repo, endpoint }: StartWorker) {
  try {
    send({ type: 'step', text: `Looking for ${issue.key} in the repository…` });
    const code = await findIssueCode(repo, issue.key);
    send({
      type: 'step',
      text: code?.branch
        ? `Reading branch ${code.branch}`
        : code
          ? `Reading ${plural(code.commits.length, 'commit')} for ${issue.key}`
          : `No branch or commit mentions ${issue.key}`,
    });

    const files: string[] = [];
    const tools = createCodeTools(repo, (file) => {
      if (!files.includes(file)) files.push(file);
    });
    const provider = createOpenAICompatible({
      name: 'assistant',
      baseURL: endpoint.baseUrl,
      apiKey: endpoint.apiKey || undefined,
    });
    send({ type: 'step', text: `Asking ${endpoint.model}…` });
    const result = await generateText({
      model: provider(endpoint.model),
      instructions: systemPrompt(job),
      prompt: issuePrompt(issue, code),
      tools,
      temperature: 0.2,
      abortSignal: stopSignal,
      stopWhen: isStepCount(MAX_STEPS),
      // The last call may only write: a small model can keep reading.
      prepareStep: ({ stepNumber, messages }) =>
        stepNumber === MAX_STEPS - 1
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
    send({ type: 'done', text, branch: code?.branch, files });
  } catch (error) {
    send({ type: 'failed', error: userError(error, endpoint) });
  }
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
