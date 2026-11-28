import { describe, expect, it } from 'vitest';
import { MCP_TOOL_GROUPS } from '../../mcp';
import {
  startingToolsets,
  TOOLSETS,
  toolsetOf,
  toolsetsMenu,
  toolsetsWith,
  toolsetText,
} from '..';

/** Every MCP tool (the built toolset is MCP's groups: mcp/__tests__/tool-access). */
const TOOL_NAMES = MCP_TOOL_GROUPS.flatMap((group) => group.tools);

describe('toolsets', () => {
  it('hold every MCP tool, each in exactly one', () => {
    const all = TOOLSETS.flatMap((set) => set.tools);
    expect(new Set(all).size).toBe(all.length);
    expect(TOOL_NAMES.filter((name) => !all.includes(name))).toEqual([]);
  });

  it('are MCP’s tool groups, in the same order', () => {
    expect(MCP_TOOL_GROUPS.map((group) => group.title)).toEqual(
      TOOLSETS.map((set) => set.title),
    );
  });

  it('name no tool in their text, so a switched-off one is never named', () => {
    const names = TOOL_NAMES;
    for (const set of TOOLSETS) {
      const text = `${toolsetText(set)} ${set.line}`;
      expect(
        names.filter((name) => text.includes(name)),
        set.id,
      ).toEqual([]);
    }
  });

  it('start a turn with the few its subject needs', () => {
    expect(startingToolsets({ issues: false })).toEqual([
      'issues',
      'draft-issues',
    ]);
    expect(startingToolsets({ issues: true })).toContain('comments');
    expect(
      startingToolsets({
        issues: false,
        scope: { kind: 'release', name: '4.2' },
      }),
    ).toContain('releases');
    expect(
      startingToolsets({ issues: false, scope: { kind: 'rule', id: 'r1' } }),
    ).toContain('rules');
  });

  it('list the rest one line each, and file the Assistant’s own rule tool', () => {
    const comments = TOOLSETS.find((set) => set.id === 'comments');
    expect(toolsetsMenu(comments ? [comments] : [])).toContain(
      `- comments: ${comments?.line}`,
    );
    expect(toolsetsMenu([])).toBeNull();
    expect(toolsetOf('propose_rule')?.id).toBe('rules');
    expect(toolsetOf('read_file')).toBeUndefined();
  });
});

describe('a toolset a tool brings (a plugin)', () => {
  it('joins the app’s, holding the tools that bring it', () => {
    const brought = {
      id: 'plugin:csv',
      title: 'Export CSV',
      line: 'CSV',
      about: 'A CSV.',
    };
    const sets = toolsetsWith([
      { name: 'get_issue' },
      { name: 'csv_export', toolset: brought },
      { name: 'csv_import', toolset: brought },
    ]);
    expect(sets.at(-1)).toMatchObject({
      id: 'plugin:csv',
      tools: ['csv_export', 'csv_import'],
    });
    expect(toolsetOf('csv_export', sets)?.id).toBe('plugin:csv');
    expect(toolsetOf('csv_export')).toBeUndefined();
  });
});
