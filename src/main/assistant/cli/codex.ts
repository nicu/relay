// Codex, driven through `codex app-server`: JSON-RPC over its stdin and
// stdout, the protocol Codex's own IDE extension and desktop app speak
// (docs/assistant.md › Coding agents). Relay starts a thread (or resumes
// the chat's), starts a turn with the prompt, streams the answer and the
// agent's own tool calls, and answers every approval Codex asks for with
// the user's choice in the chat. Only the protocol's stable methods: no
// `experimentalApi` capability is asked for.

import type { ApprovalAnswer } from '../../../shared/assistant';
import { CLI_MCP_SERVER } from '../../../shared/assistant-cli';
import { errorMessage } from '../../../shared/errors';
import type { ApprovalAsk } from '../protocol';
import { brief, program, type AgentDriver, type AgentRun } from './agent';
import { startLines } from './process';

const ASKER = 'Codex';

type Json = Record<string, unknown>;
const record = (value: unknown): Json =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Json)
    : {};
const text = (value: unknown) => (typeof value === 'string' ? value : '');

/**
 * Relay's tools for the thread: the turn's server, overriding a `relay`
 * server the user's own config may name (Relay's MCP server, set up by
 * Settings › Access), with its token in a header. Tools that only read
 * run without asking; every other one asks (`prompt`).
 */
export function codexConfig(run: Pick<AgentRun, 'relay' | 'quietTools'>) {
  if (!run.relay) return {};
  return {
    mcp_servers: {
      [CLI_MCP_SERVER]: {
        url: run.relay.url,
        http_headers: { Authorization: `Bearer ${run.relay.token}` },
        default_tools_approval_mode: 'prompt',
        tools: Object.fromEntries(
          run.quietTools.map((name) => [name, { approval_mode: 'approve' }]),
        ),
      },
    },
  };
}

/** Codex's decision for a command's or a change's approval. */
const decision = (answer: ApprovalAnswer) =>
  answer === 'allow'
    ? 'accept'
    : answer === 'allowChat'
      ? 'acceptForSession'
      : 'decline';

/** An option of Codex's question that means the answer given. */
function optionFor(
  options: { label: string }[],
  answer: ApprovalAnswer,
): string | undefined {
  const labels = options.map((option) => option.label);
  const allows = (label: string) => /allow|approve|accept|yes|run/i.test(label);
  const lasting = (label: string) =>
    /session|always|chat|remember/i.test(label);
  if (answer === 'deny')
    return labels.find((label) =>
      /deny|decline|reject|no\b|cancel/i.test(label),
    );
  if (answer === 'allowChat')
    return (
      labels.find((label) => allows(label) && lasting(label)) ??
      labels.find(allows)
    );
  return labels.find((label) => allows(label) && !lasting(label));
}

export const runCodex: AgentDriver = async (run) => {
  let failure: string | null = null;
  let answer = '';
  let modelCalls = 0;
  let threadId: string | null = null;
  let turnId: string | null = null;
  /** Files a change touches, by its item, for its approval. */
  const changes = new Map<string, string[]>();
  let finish: (
    status: 'completed' | 'interrupted' | 'failed',
  ) => void = () => {};
  const finished = new Promise<'completed' | 'interrupted' | 'failed'>(
    (resolve) => {
      finish = resolve;
    },
  );

  // Requests we sent, by id.
  let nextId = 0;
  const pending = new Map<
    number,
    { resolve: (result: unknown) => void; reject: (error: Error) => void }
  >();

  const ask = (approval: ApprovalAsk) => run.approve(approval);

  /** Codex asks: the user's answer, in its protocol's words. */
  async function answerRequest(method: string, params: Json): Promise<unknown> {
    switch (method) {
      case 'item/commandExecution/requestApproval': {
        const command = text(params.command);
        const said = await ask({
          asker: ASKER,
          title:
            params.kind === 'writeStdin'
              ? 'Type into a running command'
              : 'Run a command',
          ...(command ? { detail: command } : {}),
          ...(text(params.reason) ? { reason: text(params.reason) } : {}),
          key: `codex:command:${program(command)}`,
        });
        return { decision: decision(said) };
      }
      case 'item/fileChange/requestApproval': {
        const files = changes.get(text(params.itemId)) ?? [];
        const said = await ask({
          asker: ASKER,
          title: files.length === 1 ? 'Change a file' : 'Change files',
          ...(files.length ? { detail: files.join('\n') } : {}),
          ...(text(params.reason) ? { reason: text(params.reason) } : {}),
          key: 'codex:edit',
        });
        return { decision: decision(said) };
      }
      case 'item/permissions/requestApproval': {
        const said = await ask({
          asker: ASKER,
          title: 'Get more access',
          detail: brief(params.permissions),
          ...(text(params.reason) ? { reason: text(params.reason) } : {}),
          key: 'codex:permissions',
        });
        const asked = record(params.permissions);
        return said === 'deny'
          ? { permissions: {}, scope: 'turn' }
          : {
              permissions: {
                ...(asked.network ? { network: asked.network } : {}),
                ...(asked.fileSystem ? { fileSystem: asked.fileSystem } : {}),
              },
              scope: said === 'allowChat' ? 'session' : 'turn',
            };
      }
      case 'mcpServer/elicitation/request': {
        const server = text(params.serverName);
        const message = text(params.message);
        // A link to open, or a form to fill: not answerable from the chat.
        const form = record(params.requestedSchema);
        const fields = Object.keys(record(form.properties));
        if (params.mode === 'url' || fields.length > 0)
          return { action: 'decline', content: null, _meta: null };
        const said = await ask({
          asker: ASKER,
          title:
            server === CLI_MCP_SERVER
              ? 'Use one of Relay’s tools'
              : `Use ${server}`,
          ...(message ? { detail: message } : {}),
          key: `codex:mcp:${server}:${message}`,
        });
        return said === 'deny'
          ? { action: 'decline', content: null, _meta: null }
          : { action: 'accept', content: {}, _meta: null };
      }
      case 'item/tool/requestUserInput': {
        const answers: Record<string, { answers: string[] }> = {};
        for (const question of Array.isArray(params.questions)
          ? params.questions.map(record)
          : []) {
          const options = Array.isArray(question.options)
            ? question.options
                .map(record)
                .map((o) => ({ label: text(o.label) }))
            : [];
          const said = await ask({
            asker: ASKER,
            title: text(question.header) || 'Codex asks',
            detail: [
              text(question.question),
              ...options.map((o) => `· ${o.label}`),
            ]
              .filter(Boolean)
              .join('\n'),
            key: `codex:input:${text(question.header)}:${text(question.question)}`,
          });
          const label = optionFor(options, said);
          answers[text(question.id)] = { answers: label ? [label] : [] };
        }
        return { answers };
      }
      case 'execCommandApproval': {
        const command = Array.isArray(params.command)
          ? params.command.map(text).join(' ')
          : '';
        const said = await ask({
          asker: ASKER,
          title: 'Run a command',
          ...(command ? { detail: command } : {}),
          ...(text(params.reason) ? { reason: text(params.reason) } : {}),
          key: `codex:command:${program(command)}`,
        });
        return {
          decision:
            said === 'allow'
              ? 'approved'
              : said === 'allowChat'
                ? 'approved_for_session'
                : { denied: { rejection: 'The user said no.' } },
        };
      }
      case 'applyPatchApproval': {
        const files = Object.keys(record(params.fileChanges));
        const said = await ask({
          asker: ASKER,
          title: files.length === 1 ? 'Change a file' : 'Change files',
          ...(files.length ? { detail: files.join('\n') } : {}),
          key: 'codex:edit',
        });
        return {
          decision:
            said === 'allow'
              ? 'approved'
              : said === 'allowChat'
                ? 'approved_for_session'
                : { denied: { rejection: 'The user said no.' } },
        };
      }
      default:
        throw new Error(`Relay can’t answer ${method}.`);
    }
  }

  /** What Codex tells as the turn goes. */
  function onNotification(method: string, params: Json) {
    const item = record(params.item);
    const id = text(item.id);
    switch (method) {
      case 'item/started':
        switch (item.type) {
          case 'agentMessage':
            run.onCall(++modelCalls);
            break;
          case 'commandExecution':
            run.onToolStart({
              id,
              name: 'command',
              label: `Running ${brief(text(item.command), 80)}`,
              input: { command: text(item.command) },
            });
            break;
          case 'fileChange': {
            const files = Array.isArray(item.changes)
              ? item.changes.map((c) => text(record(c).path))
              : [];
            changes.set(id, files);
            run.onToolStart({
              id,
              name: 'edit',
              label:
                files.length === 1 ? `Editing ${files[0]}` : 'Editing files',
              input: { files },
            });
            break;
          }
          case 'webSearch':
            run.onToolStart({
              id,
              name: 'web_search',
              label: 'Searching the web',
              input: item,
            });
            break;
          case 'mcpToolCall':
            // Relay's own calls are told by its tool server.
            if (item.server !== CLI_MCP_SERVER)
              run.onToolStart({
                id,
                name: text(item.tool),
                label: `Using ${text(item.server)} › ${text(item.tool)}`,
                input: item.arguments,
              });
            break;
        }
        break;
      case 'item/completed': {
        const ms = typeof item.durationMs === 'number' ? item.durationMs : 0;
        switch (item.type) {
          case 'agentMessage':
            answer = text(item.text);
            break;
          case 'commandExecution':
            run.onToolEnd({
              id,
              name: 'command',
              input: { command: text(item.command) },
              output:
                item.status === 'declined'
                  ? 'Not allowed.'
                  : text(item.aggregatedOutput),
              ms,
              ...(item.status === 'completed' && item.exitCode === 0
                ? {}
                : { failed: true }),
            });
            break;
          case 'fileChange':
            run.onToolEnd({
              id,
              name: 'edit',
              input: { files: changes.get(id) ?? [] },
              output: text(item.status),
              ms,
              ...(item.status === 'completed' ? {} : { failed: true }),
            });
            break;
          case 'webSearch':
            run.onToolEnd({
              id,
              name: 'web_search',
              input: item,
              output: '',
              ms,
            });
            break;
          case 'mcpToolCall':
            if (item.server !== CLI_MCP_SERVER)
              run.onToolEnd({
                id,
                name: text(item.tool),
                input: item.arguments,
                output: item.error
                  ? text(record(item.error).message)
                  : brief(record(item.result).content, 4000),
                ms,
                ...(item.error ? { failed: true } : {}),
              });
            break;
        }
        break;
      }
      case 'item/agentMessage/delta':
        run.onText(text(params.delta));
        break;
      case 'error':
        if (params.willRetry !== true)
          failure = text(record(params.error).message) || 'it failed';
        break;
      case 'turn/completed': {
        const turn = record(params.turn);
        if (turn.status === 'failed')
          failure ??= text(record(turn.error).message) || 'it failed';
        finish(
          turn.status === 'interrupted'
            ? 'interrupted'
            : turn.status === 'failed'
              ? 'failed'
              : 'completed',
        );
        break;
      }
    }
  }

  const proc = startLines(run.path, ['app-server'], {
    cwd: run.cwd,
    env: process.env,
    signal: run.signal,
    onLine: (message) => {
      const id = message.id;
      const method = text(message.method);
      if (id !== undefined && !method) {
        const waiting = pending.get(id as number);
        if (!waiting) return;
        pending.delete(id as number);
        if (message.error)
          waiting.reject(
            new Error(text(record(message.error).message) || 'failed'),
          );
        else waiting.resolve(message.result);
        return;
      }
      if (id !== undefined) {
        answerRequest(method, record(message.params)).then(
          (result) => proc.send({ jsonrpc: '2.0', id, result }),
          (error: unknown) =>
            proc.send({
              jsonrpc: '2.0',
              id,
              error: { code: -32601, message: errorMessage(error) },
            }),
        );
        return;
      }
      onNotification(method, record(message.params));
    },
    onError: (error) => {
      failure = `it couldn’t start: ${error.message}`;
      finish('failed');
    },
  });
  // Gone before the turn ended: it failed (or was stopped).
  void proc.closed.then(() => {
    for (const waiting of pending.values())
      waiting.reject(new Error(proc.stderr() || 'Codex stopped.'));
    pending.clear();
    finish(run.signal.aborted ? 'interrupted' : 'failed');
  });

  const request = (method: string, params: unknown) =>
    new Promise<Json>((resolve, reject) => {
      const id = ++nextId;
      pending.set(id, {
        resolve: (result) => resolve(record(result)),
        reject,
      });
      proc.send({ jsonrpc: '2.0', id, method, params });
    });

  const stop = () => {
    if (threadId && turnId)
      void request('turn/interrupt', { threadId, turnId }).catch(() => {});
    finish('interrupted');
  };
  run.signal.addEventListener('abort', stop, { once: true });

  try {
    await request('initialize', {
      clientInfo: { name: 'relay', title: 'Relay', version: '1' },
      capabilities: null,
    });
    proc.send({ jsonrpc: '2.0', method: 'initialized' });

    const thread = {
      cwd: run.cwd,
      ...(run.model && run.model !== 'default' ? { model: run.model } : {}),
      // Every approval comes to the user, never to Codex's own reviewer;
      // nothing outside the read-only sandbox without asking.
      approvalPolicy: 'on-request',
      approvalsReviewer: 'user',
      sandbox: 'read-only',
      config: codexConfig(run),
      developerInstructions: run.instructions,
    };
    let started: Json | null = null;
    if (run.resume) {
      started = await request('thread/resume', {
        threadId: run.resume,
        ...thread,
        excludeTurns: true,
      }).catch(() => null);
    }
    started ??= await request('thread/start', thread);
    threadId = text(record(started.thread).id);
    if (!threadId) throw new Error('Codex started no thread.');

    const turn = await request('turn/start', {
      threadId,
      input: [{ type: 'text', text: run.prompt, text_elements: [] }],
    });
    turnId = text(record(turn.turn).id);
    if (run.signal.aborted) stop();

    const status = await finished;
    if (run.signal.aborted || status === 'interrupted') return null;
    if (status === 'failed' || failure)
      throw new Error(failure ?? (proc.stderr() || 'it stopped'));
    return { text: answer.trim(), session: threadId, modelCalls };
  } catch (error) {
    if (run.signal.aborted) return null;
    throw error;
  } finally {
    run.signal.removeEventListener('abort', stop);
    proc.end();
  }
};
