// @vitest-environment node
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { describe, expect, it } from 'vitest';
import { renamedArgs } from '../tools/shared';
import { registerTools } from '../server';
import { runDataTool } from '../../assistant/data-tools';
import { DEFAULT_PREFERENCES } from '../../../shared/settings';
import { toolHarness, WRITER } from './harness';

/** A client talking to the toolset through the MCP SDK, as Claude Code does. */
async function connected() {
  const harness = toolHarness({
    commands: { 'timers.start': { id: 't', started: true } },
  });
  const server = new McpServer({ name: 'relay', version: '0' });
  registerTools(server, harness.tools, WRITER, () => undefined);
  const [near, far] = InMemoryTransport.createLinkedPair();
  await server.connect(near);
  const client = new Client({ name: 'test', version: '0' });
  await client.connect(far);
  const text = async (name: string, args: Record<string, unknown>) => {
    const result = await client.callTool({ name, arguments: args });
    return {
      isError: result.isError ?? false,
      text: (result.content as { text: string }[])[0]?.text,
    };
  };
  return { harness, client, text };
}

describe('arguments are checked once, by the tool', () => {
  it('words a misfit the same for an MCP client and the Assistant', async () => {
    const { harness, text } = await connected();
    const sentence =
      "The arguments don't fit get_issue_comments: limit: Too big: expected number to be <=50.";
    expect(
      await text('get_issue_comments', { key: 'NW-1', limit: 99 }),
    ).toEqual({ isError: true, text: sentence });
    const tools = new Map(harness.tools.map((tool) => [tool.name, tool]));
    expect(
      await runDataTool(
        tools,
        'get_issue_comments',
        { key: 'NW-1', limit: 99 },
        DEFAULT_PREFERENCES,
      ),
    ).toBe(`Error: ${sentence}`);
  });

  it('lists each tool’s fields, required and described, as before', async () => {
    const { client } = await connected();
    const { tools } = await client.listTools();
    const comments = tools.find((one) => one.name === 'get_issue_comments');
    expect(comments?.inputSchema).toMatchObject({
      required: ['key'],
      properties: { key: { type: 'string', description: expect.any(String) } },
    });
  });

  it('reads old parameter names through the SDK', async () => {
    const { harness, text } = await connected();
    expect(await text('start_timer', { issueKey: 'nw-1' })).toMatchObject({
      isError: false,
    });
    expect(harness.ran).toEqual([
      {
        id: 'timers.start',
        params: { key: 'NW-1', source: 'agent', from: 'mcp' },
      },
    ]);
  });
});

describe('old parameter names', () => {
  const shape = { key: {}, keys: {} } as never;

  it('move to the new name, which wins when both are given', () => {
    expect(renamedArgs({ issueKey: 'A-1' }, shape)).toEqual({ key: 'A-1' });
    expect(renamedArgs({ epicKey: 'E-1' }, shape)).toEqual({ key: 'E-1' });
    expect(renamedArgs({ key: 'A-1', issueKey: 'B-2' }, shape)).toEqual({
      key: 'A-1',
    });
    expect(renamedArgs({ issueKeys: ['A-1'] }, shape)).toEqual({
      keys: ['A-1'],
    });
  });

  it('stay where a tool still takes them, and take a tool’s own', () => {
    expect(
      renamedArgs({ issueKey: 'A-1' }, { issueKey: {}, key: {} } as never),
    ).toEqual({ issueKey: 'A-1' });
    expect(
      renamedArgs({ ruleIds: ['r'] }, { ids: {} } as never, { ruleIds: 'ids' }),
    ).toEqual({ ids: ['r'] });
  });
});
