// Claude Code, driven in stream-json both ways: the prompt as a user
// message on its stdin, its answer, tool calls and permission prompts as
// lines on its stdout (docs/assistant.md › Coding agents). It's the
// protocol Anthropic's Agent SDK speaks to the same program; Relay speaks
// it itself, so it runs the user's own installed `claude`, unmodified,
// under their own sign-in, and ships nothing of it. Every permission prompt
// (`can_use_tool`, sent because of `--permission-prompt-tool stdio`) is
// answered with the user's choice in the chat.

import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { ApprovalAnswer } from '../../../shared/assistant';
import {
  CLI_DEFAULT_MODEL,
  CLI_MCP_SERVER,
} from '../../../shared/assistant-cli';
import type { ApprovalAsk } from '../protocol';
import { brief, program, type AgentDriver, type AgentRun } from './agent';
import { startLines } from './process';

const ASKER = 'Claude Code';
const RELAY_PREFIX = `mcp__${CLI_MCP_SERVER}__`;

type Json = Record<string, unknown>;
const record = (value: unknown): Json =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Json)
    : {};
const text = (value: unknown) => (typeof value === 'string' ? value : '');

/** Its arguments: the files it reads are written to `dir` first. */
export function claudeArgs(
  run: Pick<AgentRun, 'model' | 'resume' | 'relay' | 'quietTools' | 'maxTurns'>,
  files: { instructions: string; mcpConfig?: string },
) {
  return [
    '--print',
    '--input-format',
    'stream-json',
    '--output-format',
    'stream-json',
    '--verbose',
    '--include-partial-messages',
    // Every prompt comes to Relay, on its stdout.
    '--permission-prompt-tool',
    'stdio',
    '--permission-mode',
    'default',
    // Its own system prompt (its tools need it), then Relay's.
    '--append-system-prompt-file',
    files.instructions,
    // Relay's tools for this turn, not the user's MCP servers: a `relay`
    // server they set up would be the same tools twice.
    '--strict-mcp-config',
    // Not the linked repository's .claude settings: its hooks would run and
    // its allowed tools skip Relay's ask. No hooks at all.
    '--setting-sources',
    'user',
    '--settings',
    JSON.stringify({ disableAllHooks: true }),
    ...(files.mcpConfig ? ['--mcp-config', files.mcpConfig] : []),
    ...(run.quietTools.length > 0
      ? [
          '--allowedTools',
          run.quietTools.map((name) => `${RELAY_PREFIX}${name}`).join(','),
        ]
      : []),
    '--max-turns',
    String(run.maxTurns),
    ...(run.model && run.model !== CLI_DEFAULT_MODEL
      ? ['--model', run.model]
      : []),
    ...(run.resume ? ['--resume', run.resume] : []),
  ];
}

/** A tool's call in words: "Running git log -1", "Reading src/app.ts". */
export function claudeToolLabel(name: string, input: unknown) {
  const args = record(input);
  const path =
    text(args.file_path) || text(args.path) || text(args.notebook_path);
  switch (name) {
    case 'Bash':
      return `Running ${brief(text(args.command), 80)}`;
    case 'Read':
      return path ? `Reading ${path}` : 'Reading a file';
    case 'Edit':
    case 'MultiEdit':
    case 'Write':
    case 'NotebookEdit':
      return path ? `Editing ${path}` : 'Editing a file';
    case 'Grep':
      return text(args.pattern)
        ? `Searching for ${text(args.pattern)}`
        : 'Searching the code';
    case 'Glob':
      return text(args.pattern)
        ? `Listing ${text(args.pattern)}`
        : 'Listing files';
    case 'WebFetch':
      return text(args.url) ? `Reading ${text(args.url)}` : 'Reading a page';
    case 'WebSearch':
      return 'Searching the web';
    default:
      return `Using ${name}`;
  }
}

/** What a permission prompt asks, for the chat. */
export function claudeAsk(
  name: string,
  input: unknown,
  reason: string,
): ApprovalAsk {
  const args = record(input);
  const why = reason ? { reason } : {};
  if (name === 'Bash') {
    const command = text(args.command);
    return {
      asker: ASKER,
      title: 'Run a command',
      ...(command ? { detail: command } : {}),
      ...why,
      key: `claude:command:${program(command)}`,
    };
  }
  if (['Edit', 'MultiEdit', 'Write', 'NotebookEdit'].includes(name)) {
    const path = text(args.file_path) || text(args.notebook_path);
    return {
      asker: ASKER,
      title: 'Change a file',
      ...(path ? { detail: path } : {}),
      ...why,
      key: 'claude:edit',
    };
  }
  if (name.startsWith(RELAY_PREFIX)) {
    const tool = name.slice(RELAY_PREFIX.length);
    return {
      asker: ASKER,
      title: `Use Relay’s ${tool.replace(/_/g, ' ')}`,
      detail: brief(input),
      ...why,
      key: `claude:tool:${name}`,
    };
  }
  return {
    asker: ASKER,
    title: `Use ${name}`,
    detail: brief(input),
    ...why,
    key: `claude:tool:${name}`,
  };
}

/** Its answer to a permission prompt. */
const permission = (
  answer: ApprovalAnswer,
  input: unknown,
  toolUseID: string,
) =>
  answer === 'deny'
    ? { behavior: 'deny', message: 'The user said no.', toolUseID }
    : { behavior: 'allow', updatedInput: record(input), toolUseID };

export function createClaudeDriver(dir: string): AgentDriver {
  return async (run) => {
    const instructions = join(dir, 'instructions.md');
    await writeFile(instructions, run.instructions, { mode: 0o600 });
    let mcpConfig: string | undefined;
    if (run.relay) {
      mcpConfig = join(dir, 'mcp.json');
      await writeFile(
        mcpConfig,
        JSON.stringify({
          mcpServers: {
            [CLI_MCP_SERVER]: {
              type: 'http',
              url: run.relay.url,
              headers: { Authorization: `Bearer ${run.relay.token}` },
            },
          },
        }),
        { mode: 0o600 },
      );
    }

    let answer: string | null = null;
    let said = '';
    let failure: string | null = null;
    let session: string | undefined;
    let modelCalls = 0;
    /** Its own tool calls still running, by id. */
    const started = new Map<
      string,
      { name: string; input: unknown; at: number }
    >();
    let requests = 0;

    const proc = startLines(
      run.path,
      claudeArgs(run, { instructions, mcpConfig }),
      {
        cwd: run.cwd,
        env: process.env,
        signal: run.signal,
        onLine: (line) => onLine(line),
        onError: (error) => {
          failure = `it couldn’t start: ${error.message}`;
        },
      },
    );

    const reply = (requestId: string, response: unknown) =>
      proc.send({
        type: 'control_response',
        response: { subtype: 'success', request_id: requestId, response },
      });
    const refuse = (requestId: string, error: string) =>
      proc.send({
        type: 'control_response',
        response: { subtype: 'error', request_id: requestId, error },
      });

    function onLine(line: Json) {
      switch (line.type) {
        case 'control_request': {
          const id = text(line.request_id);
          const request = record(line.request);
          if (request.subtype !== 'can_use_tool') {
            refuse(id, `Relay doesn’t answer ${text(request.subtype)}.`);
            return;
          }
          const name = text(request.tool_name);
          const reason =
            text(request.decision_reason) ||
            text(request.description) ||
            text(request.title);
          void run.approve(claudeAsk(name, request.input, reason)).then(
            (said) =>
              reply(
                id,
                permission(said, request.input, text(request.tool_use_id)),
              ),
            () =>
              reply(
                id,
                permission('deny', request.input, text(request.tool_use_id)),
              ),
          );
          return;
        }
        case 'system':
          if (line.subtype === 'init') {
            session = text(line.session_id) || session;
            const servers = Array.isArray(line.mcp_servers)
              ? line.mcp_servers.map(record)
              : [];
            const relay = servers.find((s) => s.name === CLI_MCP_SERVER);
            if (
              relay &&
              relay.status !== 'connected' &&
              relay.status !== 'pending'
            )
              failure = 'it couldn’t reach Relay’s tools';
          }
          return;
        case 'stream_event': {
          const event = record(line.event);
          if (event.type === 'message_start') {
            said = '';
            run.onCall(++modelCalls);
            return;
          }
          const delta = record(event.delta);
          if (
            event.type === 'content_block_delta' &&
            delta.type === 'text_delta'
          ) {
            said += text(delta.text);
            run.onText(text(delta.text));
          }
          return;
        }
        case 'assistant': {
          for (const block of contentOf(line)) {
            if (block.type !== 'tool_use') continue;
            const name = text(block.name);
            // Relay's own calls are told by its tool server.
            if (name.startsWith(RELAY_PREFIX)) continue;
            const id = text(block.id);
            started.set(id, { name, input: block.input, at: Date.now() });
            run.onToolStart({
              id,
              name,
              label: claudeToolLabel(name, block.input),
              input: block.input,
            });
          }
          return;
        }
        case 'user': {
          for (const block of contentOf(line)) {
            if (block.type !== 'tool_result') continue;
            const id = text(block.tool_use_id);
            const call = started.get(id);
            if (!call) continue;
            started.delete(id);
            run.onToolEnd({
              id,
              name: call.name,
              input: call.input,
              output: resultText(block.content),
              ms: Date.now() - call.at,
              ...(block.is_error === true ? { failed: true } : {}),
            });
          }
          return;
        }
        case 'result': {
          session = text(line.session_id) || session;
          const result = text(line.result).trim();
          if (line.is_error === true) {
            // Out of turns with something said: that is the answer.
            if (line.subtype === 'error_max_turns' && said.trim())
              answer = said.trim();
            else failure ??= result || text(line.subtype) || 'it failed';
          } else {
            answer = result || said.trim();
          }
          // One turn: its stdin closes and it exits.
          proc.end();
          return;
        }
      }
    }

    const stop = () => {
      proc.send({
        type: 'control_request',
        request_id: `relay-${++requests}`,
        request: { subtype: 'interrupt' },
      });
      proc.end();
    };
    run.signal.addEventListener('abort', stop, { once: true });
    try {
      proc.send({
        type: 'user',
        message: { role: 'user', content: run.prompt },
        parent_tool_use_id: null,
        session_id: '',
      });
      const code = await proc.closed;
      if (run.signal.aborted) return null;
      if (answer !== null && !failure)
        return {
          text: answer,
          modelCalls: Math.max(modelCalls, 1),
          ...(session ? { session } : {}),
        };
      throw new Error(
        failure ?? (proc.stderr() || `it exited with ${code ?? 'no'} status`),
      );
    } finally {
      run.signal.removeEventListener('abort', stop);
      proc.end();
    }
  };
}

/** A stream-json message's content blocks. */
function contentOf(line: Json): Json[] {
  const content = record(line.message).content;
  return Array.isArray(content) ? content.map(record) : [];
}

/** A tool result's content as text. */
function resultText(content: unknown): string {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content
    .map(record)
    .map((block) =>
      block.type === 'text' ? text(block.text) : `[${text(block.type)}]`,
    )
    .join('\n');
}
