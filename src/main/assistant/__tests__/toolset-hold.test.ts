// @vitest-environment node
import { dynamicTool, jsonSchema, type ToolSet } from 'ai';
import { describe, expect, it } from 'vitest';
import { holdToolsets } from '../toolset-hold';

const stub = () =>
  dynamicTool({
    description: '',
    inputSchema: jsonSchema({ type: 'object', properties: {} }),
    execute: () => Promise.resolve(null),
  });

const turnTools = (): ToolSet => ({
  get_issue: stub(),
  list_comments: stub(),
  add_comment: stub(),
  get_worklogs: stub(),
  read_file: stub(),
});

const load = (tools: ToolSet, name: string) =>
  tools.load_toolset.execute?.({ name }, {
    toolCallId: 'c',
    messages: [],
  } as never) as Promise<string>;

describe('the toolsets a turn holds', () => {
  it('offers those it starts with, the code tools, and load_toolset', () => {
    const tools = turnTools();
    const { active } = holdToolsets(tools, ['issues']);
    expect([...active].sort()).toEqual(
      ['get_issue', 'load_toolset', 'read_file'].sort(),
    );
    // Every tool stays declared, to be loaded later.
    expect(Object.keys(tools)).toContain('get_worklogs');
  });

  it('loads another by name: its tools join, its text is the answer', async () => {
    const tools = turnTools();
    const held = holdToolsets(tools, ['issues']);
    const answer = await load(tools, 'comments');
    expect(answer).toContain('## Comments');
    expect(answer).toContain('list_comments, add_comment');
    expect(held.active.has('add_comment')).toBe(true);
    expect(held.takeLoaded()).toEqual(['list_comments', 'add_comment']);
    // Taken once.
    expect(held.takeLoaded()).toEqual([]);
    expect(await load(tools, 'comments')).toContain('loaded already');
    expect(await load(tools, 'nope')).toContain('These can be loaded');
  });

  it('has no load_toolset when nothing else is there', () => {
    const tools: ToolSet = { get_issue: stub() };
    holdToolsets(tools, ['issues']);
    expect(tools.load_toolset).toBeUndefined();
  });
});
