// @vitest-environment node
import { dynamicTool, jsonSchema, type ToolSet } from 'ai';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { askClaude } from '../claude';
import { holdToolsets } from '../toolset-hold';

// Anthropic's SDK, answering what each test queues: a tool call, then words.
const sent: Record<string, unknown>[] = [];
let answers: unknown[] = [];
vi.mock('@anthropic-ai/sdk', () => {
  class APIError extends Error {}
  class Anthropic {
    static APIError = APIError;
    models = { retrieve: () => Promise.resolve(null) };
    beta = {
      messages: {
        stream: (params: Record<string, unknown>) => {
          // What was sent then, not as it grows after.
          sent.push(structuredClone(params));
          const message = answers.shift();
          return {
            on: () => undefined,
            finalMessage: () => Promise.resolve(message),
          };
        },
      },
    };
  }
  return { default: Anthropic };
});

const stub = () =>
  dynamicTool({
    description: 'A tool.',
    inputSchema: jsonSchema({ type: 'object', properties: {} }),
    execute: () => Promise.resolve('ok'),
  });

const ask = (model: string) => {
  const tools: ToolSet = { get_issue: stub(), list_comments: stub() };
  const held = holdToolsets(tools, ['issues']);
  return askClaude({
    apiKey: 'k',
    model,
    instructions: 'Be brief.',
    history: [],
    request: 'What was said on PAY-1?',
    tools,
    active: held.active,
    takeLoaded: held.takeLoaded,
    maxSteps: 4,
    signal: new AbortController().signal,
    onCall: () => undefined,
    onText: () => undefined,
    onToolStart: () => undefined,
    onToolEnd: () => undefined,
  });
};

const loadsComments = {
  content: [
    {
      type: 'tool_use',
      id: 't1',
      name: 'load_toolset',
      input: { name: 'comments' },
    },
  ],
  stop_reason: 'tool_use',
};
const answer = {
  content: [{ type: 'text', text: 'Nothing yet.' }],
  stop_reason: 'end_turn',
};

describe('a toolset loaded mid-run, on Claude', () => {
  beforeEach(() => {
    sent.length = 0;
    answers = [loadsComments, answer];
  });

  it('declares every tool once, the rest deferred, and adds them after what was sent', async () => {
    await ask('claude-opus-5-5');
    const [first, second] = sent;
    // The same tools on both calls: the cached prefix holds.
    expect(second.tools).toEqual(first.tools);
    expect(first.tools).toMatchObject([
      { name: 'get_issue' },
      { name: 'list_comments', defer_loading: true },
      { name: 'load_toolset' },
    ]);
    expect(first.betas).toContain('mid-conversation-tool-changes-2026-07-01');
    // The loaded toolset's text is the call's result; its tools come in
    // by reference, last.
    const messages = second.messages as { role: string; content: unknown }[];
    expect(JSON.stringify(messages.at(-2))).toContain('## Comments');
    expect(messages.at(-1)).toEqual({
      role: 'system',
      content: [
        {
          type: 'tool_addition',
          tool: { type: 'tool_reference', name: 'list_comments' },
        },
      ],
    });
  });

  it('sends a model that can’t add tools the ones held, call by call', async () => {
    await ask('claude-sonnet-5');
    const names = (params: Record<string, unknown>) =>
      (params.tools as { name: string }[]).map((tool) => tool.name);
    expect(names(sent[0])).toEqual(['get_issue', 'load_toolset']);
    expect(names(sent[1])).toEqual([
      'get_issue',
      'list_comments',
      'load_toolset',
    ]);
    expect(JSON.stringify(sent[1].messages)).not.toContain('tool_addition');
  });
});

describe('a screenshot, on Claude', () => {
  beforeEach(() => {
    sent.length = 0;
    answers = [
      {
        content: [
          { type: 'tool_use', id: 's1', name: 'browser_screenshot', input: {} },
        ],
        stop_reason: 'tool_use',
      },
      answer,
    ];
  });

  it('sends its picture beside the text, and keeps the text alone', async () => {
    const tools: ToolSet = {
      browser_screenshot: dynamicTool({
        description: 'Pictures a tab.',
        inputSchema: jsonSchema({ type: 'object', properties: {} }),
        execute: () =>
          Promise.resolve({
            kind: 'pictured',
            text: '{"tab":"c1.7"}',
            images: [{ data: 'AAAA', mimeType: 'image/png' }],
          }),
      }),
    };
    const held = holdToolsets(tools, []);
    const ended: unknown[] = [];
    const asked = await askClaude({
      apiKey: 'k',
      model: 'claude-opus-5-5',
      instructions: 'Be brief.',
      history: [],
      request: 'How does the cart look?',
      tools,
      active: new Set(['browser_screenshot', ...held.active]),
      takeLoaded: held.takeLoaded,
      maxSteps: 4,
      signal: new AbortController().signal,
      onCall: () => undefined,
      onText: () => undefined,
      onToolStart: () => undefined,
      onToolEnd: (call) => ended.push(call.output),
    });
    const messages = sent[1].messages as { role: string; content: unknown }[];
    expect(messages.at(-1)).toMatchObject({
      role: 'user',
      content: [
        {
          type: 'tool_result',
          tool_use_id: 's1',
          content: [
            { type: 'text', text: '{"tab":"c1.7"}' },
            {
              type: 'image',
              source: { type: 'base64', media_type: 'image/png', data: 'AAAA' },
            },
          ],
        },
      ],
    });
    expect(ended).toEqual(['{"tab":"c1.7"}']);
    expect(asked?.calls[0].output).toBe('{"tab":"c1.7"}');
  });
});
