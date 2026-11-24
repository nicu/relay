// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import type { McpCaller } from '../types';
import { READER, toolHarness } from './harness';

vi.mock('electron', () => {
  throw new Error('the MCP tools need no Electron');
});

// A call that fails is on the Errors page (docs/data-layer.md › Error log):
// an MCP client's as MCP's, with its name; the Assistant's as its own.

const ASSISTANT: McpCaller = { ...READER, local: { askFirst: false } };

describe('a tool call that fails', () => {
  it('is recorded once per tool, by whoever called it', async () => {
    const t = toolHarness();
    const missing = await t.call('get_issue', { key: 'NW-404' }, READER);
    expect(missing.ok).toBe(false);
    await t.call('get_issue', { key: 'NW-404' }, ASSISTANT);
    const { entries } = t.errors.repository.list({});
    expect(
      entries.map(({ source, command, details }) => ({
        source,
        command,
        client: details.extra?.client,
      })),
    ).toEqual([
      { source: 'assistant', command: 'get_issue', client: undefined },
      { source: 'mcp', command: 'get_issue', client: READER.client.label },
    ]);
  });

  it('that works records nothing', async () => {
    const t = toolHarness();
    t.addIssue('NW-1');
    expect((await t.call('get_issue', { key: 'NW-1' }, READER)).ok).toBe(true);
    expect(t.errors.repository.list({}).entries).toEqual([]);
  });
});
