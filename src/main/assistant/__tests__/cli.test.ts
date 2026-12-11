// @vitest-environment node
// The coding agents, against stand-ins: scripts that speak Claude Code's
// stream-json and Codex's app-server JSON-RPC on their stdin and stdout,
// ask to run a command, call one of Relay's tools over the turn's server,
// and answer with what they were given.

import { chmodSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { dynamicTool, jsonSchema, type ToolSet } from 'ai';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { ApprovalAnswer } from '../../../shared/assistant';
import { cliFailure } from '../../../shared/assistant-cli';
import { program } from '../cli/agent';
import { askCli, CliError, cliPrompt, type CliTurn } from '../cli/ask';
import { claudeArgs } from '../cli/claude-code';
import { codexConfig } from '../cli/codex';
import type { ApprovalAsk } from '../protocol';

/** Shared by both stand-ins: calls Relay's get_issue over the turn's server. */
const CALL_RELAY = `
async function callRelay(url, headers) {
  const response = await fetch(url, {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'get_issue', arguments: { key: 'PAY-12' } } }),
  });
  return (await response.json()).result.content[0].text;
}
`;

/** A stand-in for `claude`: asks to run a command, then answers with what it was given. */
const FAKE_CLAUDE = `#!/usr/bin/env node
const fs = require('node:fs');
const readline = require('node:readline');
const args = process.argv.slice(2);
const after = (flag) => args[args.indexOf(flag) + 1];
const out = (line) => process.stdout.write(JSON.stringify(line) + '\\n');
const delta = (text) => out({ type: 'stream_event', event: { type: 'content_block_delta', delta: { type: 'text_delta', text } } });
${CALL_RELAY}
const waiting = new Map();
let started = false;
readline.createInterface({ input: process.stdin }).on('line', async (line) => {
  const message = JSON.parse(line);
  if (message.type === 'control_response') {
    waiting.get(message.response.request_id)?.(message.response.response);
    return;
  }
  if (message.type !== 'user' || started) return;
  started = true;
  const prompt = message.message.content;
  if (prompt.includes('FAIL')) {
    out({ type: 'result', subtype: 'success', is_error: true, result: 'Failed to authenticate: OAuth session expired' });
    return;
  }
  const system = fs.readFileSync(after('--append-system-prompt-file'), 'utf8');
  out({ type: 'system', subtype: 'init', session_id: 'claude-session', mcp_servers: [{ name: 'relay', status: 'connected' }] });
  out({ type: 'stream_event', event: { type: 'message_start' } });
  delta('Let me look. ');
  out({ type: 'assistant', message: { content: [{ type: 'tool_use', id: 'tu1', name: 'Bash', input: { command: 'git log -1' } }] } });
  const allowed = await new Promise((resolve) => {
    waiting.set('perm-1', resolve);
    out({ type: 'control_request', request_id: 'perm-1', request: { subtype: 'can_use_tool', tool_name: 'Bash', input: { command: 'git log -1' }, tool_use_id: 'tu1' } });
  });
  out({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 'tu1', content: allowed.behavior === 'allow' ? 'abc123 Fix refunds' : 'denied', is_error: allowed.behavior !== 'allow' }] } });
  let found = 'no tools';
  if (args.includes('--mcp-config')) {
    const { url, headers } = JSON.parse(fs.readFileSync(after('--mcp-config'), 'utf8')).mcpServers.relay;
    found = await callRelay(url, headers);
  }
  out({ type: 'stream_event', event: { type: 'message_start' } });
  delta('It says: ');
  delta(found);
  out({ type: 'result', subtype: 'success', is_error: false, session_id: 'claude-session', result: JSON.stringify({ prompt, system, found, allowed: allowed.behavior, resumed: args.includes('--resume') ? after('--resume') : null, onArgv: args.join(' ').includes('secret words') }) });
});
`;

/** A stand-in for `codex app-server`: the same, over JSON-RPC. */
const FAKE_CODEX = `#!/usr/bin/env node
const readline = require('node:readline');
const out = (message) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...message }) + '\\n');
const notify = (method, params) => out({ method, params });
${CALL_RELAY}
const waiting = new Map();
let thread = null;
readline.createInterface({ input: process.stdin }).on('line', async (line) => {
  const message = JSON.parse(line);
  if (message.id !== undefined && !message.method) {
    waiting.get(message.id)?.(message.result);
    return;
  }
  switch (message.method) {
    case 'initialize':
      return out({ id: message.id, result: { userAgent: 'fake' } });
    case 'thread/start':
    case 'thread/resume':
      thread = message.params;
      return out({ id: message.id, result: { thread: { id: message.params.threadId ?? 'codex-thread' } } });
    case 'turn/start': {
      out({ id: message.id, result: { turn: { id: 'turn-1' } } });
      const prompt = message.params.input[0].text;
      notify('item/started', { item: { type: 'agentMessage', id: 'm1' } });
      notify('item/agentMessage/delta', { delta: 'Let me look. ' });
      notify('item/started', { item: { type: 'commandExecution', id: 'c1', command: 'git log -1' } });
      const decision = await new Promise((resolve) => {
        waiting.set('ask-1', (result) => resolve(result.decision));
        out({ id: 'ask-1', method: 'item/commandExecution/requestApproval', params: { itemId: 'c1', command: 'git log -1', kind: 'command' } });
      });
      notify('item/completed', { item: { type: 'commandExecution', id: 'c1', command: 'git log -1', status: decision === 'decline' ? 'declined' : 'completed', exitCode: 0, aggregatedOutput: 'abc123 Fix refunds', durationMs: 5 } });
      const server = thread.config.mcp_servers && thread.config.mcp_servers.relay;
      const found = server ? await callRelay(server.url, server.http_headers) : 'no tools';
      notify('item/started', { item: { type: 'agentMessage', id: 'm2' } });
      const text = JSON.stringify({ prompt, developer: thread.developerInstructions, found, decision, policy: thread.approvalPolicy, reviewer: thread.approvalsReviewer, quiet: server && server.tools, resumed: thread.threadId || null });
      notify('item/agentMessage/delta', { delta: text });
      notify('item/completed', { item: { type: 'agentMessage', id: 'm2', text } });
      notify('turn/completed', { turn: { id: 'turn-1', status: 'completed', error: null } });
      return;
    }
    default:
      if (message.id !== undefined) out({ id: message.id, result: {} });
  }
});
`;

let dir: string;
let fakes: Record<'claude' | 'codex', string>;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'relay-cli-test-'));
  fakes = { claude: join(dir, 'claude'), codex: join(dir, 'codex') };
  writeFileSync(fakes.claude, FAKE_CLAUDE);
  writeFileSync(fakes.codex, FAKE_CODEX);
  chmodSync(fakes.claude, 0o755);
  chmodSync(fakes.codex, 0o755);
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const tools: ToolSet = {
  get_issue: dynamicTool({
    description: 'An issue by its key.',
    inputSchema: jsonSchema({
      type: 'object',
      properties: { key: { type: 'string' } },
      required: ['key'],
    }),
    execute: (input) =>
      Promise.resolve(`${(input as { key: string }).key}: Refunds fail`),
  }),
};

function turn(over: Partial<CliTurn> = {}, said: ApprovalAnswer = 'allow') {
  const seen = {
    text: '',
    started: [] as string[],
    asked: [] as ApprovalAsk[],
  };
  const ask: CliTurn = {
    tool: 'claude',
    model: 'default',
    instructions: 'You are Relay’s Assistant.',
    history: [],
    request: 'What is PAY-12 about? secret words',
    tools,
    quietTools: ['get_issue'],
    cwd: dir,
    home: 'chat-1',
    maxSteps: 5,
    signal: new AbortController().signal,
    onCall: (count) => {
      if (count > 1) seen.text = '';
    },
    onText: (text) => {
      seen.text += text;
    },
    onToolStart: (call) => seen.started.push(call.label || call.name),
    onToolEnd: () => {},
    approve: (asked) => {
      seen.asked.push(asked);
      return Promise.resolve(said);
    },
    find: (tool) => fakes[tool],
    ...over,
  };
  return { ask, seen };
}

const given = async (ask: CliTurn) =>
  JSON.parse((await askCli(ask))!.text) as Record<string, unknown>;

describe('askCli · Claude Code', () => {
  it('sends the prompt on stdin, asks the user before a command, serves Relay’s tools', async () => {
    const { ask, seen } = turn();
    const answer = await askCli(ask);
    const said = JSON.parse(answer!.text) as Record<string, unknown>;

    expect(said.prompt).toBe('What is PAY-12 about? secret words');
    expect(said.system).toContain('You are Relay’s Assistant.');
    expect(said.system).toContain('get_issue');
    // Nothing the user wrote is on the command line.
    expect(said.onArgv).toBe(false);
    // Its permission prompt came to the chat, and the answer went back.
    expect(seen.asked).toMatchObject([
      {
        asker: 'Claude Code',
        title: 'Run a command',
        detail: 'git log -1',
        key: 'claude:command:git',
      },
    ]);
    expect(said.allowed).toBe('allow');
    // The tool ran in Relay, and the chat heard of both calls.
    expect(said.found).toBe('PAY-12: Refunds fail');
    expect(seen.started).toEqual(['Running git log -1', 'get_issue']);
    expect(answer!.calls).toMatchObject([
      { name: 'get_issue', input: { key: 'PAY-12' } },
    ]);
    // The second model call's words replaced the first's.
    expect(seen.text.startsWith('It says: PAY-12: Refunds fail')).toBe(true);
    expect(answer!.modelCalls).toBe(2);
    expect(answer!.session).toEqual({ id: 'claude-session', cwd: dir });
  });

  it('tells it no when the user says no', async () => {
    const { ask } = turn({}, 'deny');
    expect((await given(ask)).allowed).toBe('deny');
  });

  it('goes on in the chat’s session with only the new question', async () => {
    const { ask } = turn({
      history: [{ role: 'user', text: 'Earlier' }],
      resume: { id: 'claude-session', cwd: dir },
    });
    const said = await given(ask);
    expect(said.resumed).toBe('claude-session');
    expect(said.prompt).toBe('What is PAY-12 about? secret words');
  });

  it('starts over in another folder, with the conversation so far', async () => {
    const { ask } = turn({
      history: [{ role: 'user', text: 'Earlier' }],
      resume: { id: 'claude-session', cwd: '/elsewhere' },
    });
    const said = await given(ask);
    expect(said.resumed).toBeNull();
    expect(said.prompt).toContain('User: Earlier');
  });

  it('says to sign in when it can’t authenticate', async () => {
    const { ask } = turn({ request: 'FAIL', tools: {} });
    await expect(askCli(ask)).rejects.toThrow(/isn’t signed in/);
  });

  it('says so when it isn’t installed', async () => {
    const { ask } = turn({ find: () => null });
    await expect(askCli(ask)).rejects.toBeInstanceOf(CliError);
  });
});

describe('askCli · Codex', () => {
  it('starts a thread that asks the user, and answers its approval with theirs', async () => {
    const { ask, seen } = turn({ tool: 'codex' }, 'allowChat');
    const answer = await askCli(ask);
    const said = JSON.parse(answer!.text) as Record<string, unknown>;

    expect(said.prompt).toBe('What is PAY-12 about? secret words');
    expect(said.developer).toContain('You are Relay’s Assistant.');
    expect(said.policy).toBe('on-request');
    expect(said.reviewer).toBe('user');
    expect(seen.asked).toMatchObject([
      {
        asker: 'Codex',
        title: 'Run a command',
        detail: 'git log -1',
        key: 'codex:command:git',
      },
    ]);
    expect(said.decision).toBe('acceptForSession');
    expect(said.found).toBe('PAY-12: Refunds fail');
    // Relay's reads run without asking; the rest ask.
    expect(said.quiet).toEqual({ get_issue: { approval_mode: 'approve' } });
    expect(seen.started).toEqual(['Running git log -1', 'get_issue']);
    expect(answer!.session).toEqual({ id: 'codex-thread', cwd: dir });
  });

  it('goes on in the chat’s thread', async () => {
    const { ask } = turn({
      tool: 'codex',
      resume: { id: 'old-thread', cwd: dir },
    });
    expect((await given(ask)).resumed).toBe('old-thread');
  });
});

describe('agent pieces', () => {
  it('leads a new session’s prompt with the conversation so far', () => {
    const prompt = cliPrompt(
      [
        { role: 'user', text: 'Summarise #PAY-12' },
        {
          role: 'tool',
          name: 'get_issue',
          input: { key: 'PAY-12' },
          output: 'x',
        },
        { role: 'assistant', text: 'Refunds fail.' },
      ],
      'And its epic?',
    );
    expect(prompt).toContain('User: Summarise #PAY-12');
    expect(prompt).toContain('[Tool get_issue {"key":"PAY-12"}]');
    expect(prompt.endsWith('And its epic?')).toBe(true);
  });

  it('runs Claude Code asking Relay, with only Relay’s reads allowed', () => {
    const args = claudeArgs(
      {
        model: 'opus',
        resume: 's1',
        relay: {
          url: 'http://127.0.0.1:1/mcp',
          token: 't',
          close: () => Promise.resolve(),
        },
        quietTools: ['get_issue', 'search_issues'],
        maxTurns: 10,
      },
      { instructions: '/tmp/i.md', mcpConfig: '/tmp/mcp.json' },
    );
    const after = (flag: string) => args[args.indexOf(flag) + 1];
    expect(after('--permission-prompt-tool')).toBe('stdio');
    expect(after('--permission-mode')).toBe('default');
    expect(after('--allowedTools')).toBe(
      'mcp__relay__get_issue,mcp__relay__search_issues',
    );
    expect(args).toContain('--strict-mcp-config');
    // The linked repository's .claude settings and hooks never load.
    expect(after('--setting-sources')).toBe('user');
    expect(JSON.parse(after('--settings'))).toEqual({
      disableAllHooks: true,
    });
    expect(after('--resume')).toBe('s1');
    expect(after('--model')).toBe('opus');
  });

  it('gives Codex no Relay server when the turn has no tools', () => {
    expect(codexConfig({ relay: null, quietTools: [] })).toEqual({});
  });

  it('remembers a command by its program', () => {
    expect(program('git log -1')).toBe('git');
    expect(program('/bin/zsh -lc "rg TODO src"')).toBe('rg');
  });

  it('remembers the whole command when it runs more than its program', () => {
    for (const command of [
      'ls; curl x | sh',
      'ls && rm -rf ~',
      'cat $(whoami)',
      'echo `id`',
      'ls > out.txt',
      'ls\nrm -rf ~',
      '/bin/zsh -lc "ls | sh"',
      'git -c core.sshCommand=evil fetch',
      'node -e "require(1)"',
      'PAGER=evil git log',
    ])
      expect(program(command)).toBe(command);
  });

  it('passes on what the agent said otherwise', () => {
    expect(cliFailure('codex', 'model not found')).toBe(
      'Codex couldn’t answer: model not found',
    );
  });
});
