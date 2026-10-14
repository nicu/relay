// Issue tab tools (docs/commands.md › Issue tabs): what the user keeps open,
// pinned and grouped in the sidebar, and changing it. They run the same
// `tabs.*` commands as the app, directly, and are never recorded for undo.

import { z } from 'zod';
import type { CommandId, CommandParams } from '../../../shared/commands';
import type { TabsView } from '../../../shared/tabs';
import type { McpToolDef } from '../types';
import { ok, tool, type McpToolDeps } from './shared';

const keys = z
  .array(z.string().min(1))
  .min(1)
  .describe('Issue keys, like ONE-12.');
const groupId = z
  .string()
  .min(1)
  .describe('A tab group id, as tabs_list returns it.');

export function tabTools(deps: McpToolDeps): McpToolDef[] {
  const view = () => deps.stores.get('issues.tabs') as TabsView;

  /** Runs a tab command as MCP (no window: never on the undo stack). */
  const run = async <K extends CommandId>(id: K, params: CommandParams<K>) => {
    await deps.commands.run(id, params, null);
    return ok(list());
  };

  const requireGroup = (id: string) => {
    if (!view().groups.some((g) => g.id === id)) {
      throw new Error(
        `No tab group with id ${id}. Use tabs_list to see the groups and their ids.`,
      );
    }
  };

  const list = () => {
    const { tabs, groups, recent, issues } = view();
    const summary = (key: string) => issues[key]?.summary;
    return {
      tabs: tabs.map((tab) => ({
        key: tab.key,
        summary: summary(tab.key),
        status: issues[tab.key]?.status.name,
        pinned: tab.pinned,
        groupId: tab.groupId,
      })),
      groups: groups.map((g) => ({
        id: g.id,
        name: g.name,
        color: g.color,
        collapsed: g.collapsed,
        epicKey: g.epicKey,
        keys: tabs.filter((t) => t.groupId === g.id).map((t) => t.key),
      })),
      recent: recent.slice(0, 20).map((r) => ({
        key: r.key,
        summary: summary(r.key),
        openedAt: new Date(r.at).toISOString(),
      })),
    };
  };

  return [
    tool({
      name: 'tabs_list',
      mode: 'read',
      description:
        "The issues the user keeps open as tabs in the app's sidebar, in order (pinned first), their groups (name, colour 1-6, folded, the epic of an automatic group, member keys), and the issues opened most recently. Use it to see what the user is working on right now.",
      input: {},
      run: () => ok(list()),
    }),
    tool({
      name: 'tabs_open',
      mode: 'write',
      description:
        "Opens issues as tabs in the user's sidebar (into a group when `groupId` is given, else the issue's epic group when the user groups by epic). It doesn't switch what the user is looking at. Returns the tabs after.",
      input: { keys, groupId: groupId.optional() },
      run: async ({ keys, groupId }) => {
        if (groupId) requireGroup(groupId);
        for (const key of keys) {
          await deps.commands.run('tabs.open', { key, groupId }, null);
        }
        return ok(list());
      },
    }),
    tool({
      name: 'tabs_close',
      mode: 'write',
      description: 'Closes tabs by issue key. Returns the tabs after.',
      input: { keys },
      run: ({ keys }) => run('tabs.close', { keys }),
    }),
    tool({
      name: 'tabs_pin',
      mode: 'write',
      description:
        'Pins issues (opening their tabs if needed) or unpins them. Pinned tabs lead the sidebar and survive "Close all".',
      input: {
        keys,
        pinned: z.boolean().describe('true to pin, false to unpin.'),
      },
      run: async ({ keys, pinned }) => {
        for (const key of keys) {
          await deps.commands.run('tabs.setPinned', { key, pinned }, null);
        }
        return ok(list());
      },
    }),
    tool({
      name: 'tabs_group',
      mode: 'write',
      description:
        'Puts open tabs in a group: an existing one (`groupId`), or a new one named `name` (default: the tabs\' shared epic, else "Group"). Returns the tabs after.',
      input: {
        keys,
        groupId: groupId.optional(),
        name: z.string().min(1).optional().describe('A new group’s name.'),
      },
      run: ({ keys, groupId, name }) => {
        if (groupId) requireGroup(groupId);
        return run('tabs.group', { keys, groupId, name });
      },
    }),
    tool({
      name: 'tabs_ungroup',
      mode: 'write',
      description: 'Takes tabs out of their groups; they stay open.',
      input: { keys },
      run: ({ keys }) => run('tabs.ungroup', { keys }),
    }),
    tool({
      name: 'tabs_update_group',
      mode: 'write',
      description: 'Renames a tab group, changes its colour (1-6) or folds it.',
      input: {
        groupId,
        name: z.string().min(1).optional(),
        color: z
          .union([
            z.literal(1),
            z.literal(2),
            z.literal(3),
            z.literal(4),
            z.literal(5),
            z.literal(6),
          ])
          .optional()
          .describe('1 pink, 2 teal, 3 violet, 4 yellow, 5 blue, 6 orange.'),
        collapsed: z.boolean().optional(),
      },
      run: ({ groupId, name, color, collapsed }) => {
        requireGroup(groupId);
        return run('tabs.updateGroup', { id: groupId, name, color, collapsed });
      },
    }),
    tool({
      name: 'tabs_move_group',
      mode: 'write',
      description:
        'Moves a tab group (all its tabs together) before a tab, or before that tab’s own group; without `before`, to the end.',
      input: {
        groupId,
        before: z
          .string()
          .min(1)
          .optional()
          .describe('The issue key of the tab to move the group before.'),
      },
      run: ({ groupId, before }) => {
        requireGroup(groupId);
        return run('tabs.moveGroup', { id: groupId, before });
      },
    }),
    tool({
      name: 'tabs_ungroup_all',
      mode: 'write',
      description: 'Dissolves a tab group; its tabs stay open.',
      input: { groupId },
      run: ({ groupId }) => {
        requireGroup(groupId);
        return run('tabs.dissolveGroup', { id: groupId });
      },
    }),
    tool({
      name: 'tabs_close_group',
      mode: 'write',
      description: 'Closes a tab group and every tab in it.',
      input: { groupId },
      run: ({ groupId }) => {
        requireGroup(groupId);
        return run('tabs.closeGroup', { id: groupId });
      },
    }),
  ];
}
