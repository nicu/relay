// Plugins (docs/plugins.md › Commands and slots): what an MCP client can run
// of them. `plugins_run` runs a plugin's command through `plugins.run`, as a
// click or ⌘K does, for a caller at least as trusted as the plugin
// (`mayRunPlugin`): a read client never runs a read & write plugin's command.

import { z } from 'zod';
import { mayRunPlugin } from '../../../shared/access';
import {
  pluginCommandId,
  splitPluginCommandId,
  type PluginInfo,
} from '../../../shared/plugins/manifest';
import type { McpToolDef } from '../types';
import { ok, tool, type McpToolDeps } from './shared';

export function pluginTools(deps: McpToolDeps): McpToolDef[] {
  const plugins = (): PluginInfo[] => deps.stores.get('plugins.list') ?? [];
  return [
    tool({
      name: 'plugins_run',
      description:
        "Runs one of a plugin's commands (`<plugin>.<command>`, e.g. `worklogs-csv.export`) with `params`, as the user's click does, and returns its result. Only plugins the user turned on, and only ones that may do no more than this client may: a read client runs read plugins' commands. Without `command`, lists the commands it may run.",
      input: {
        command: z
          .string()
          .optional()
          .describe('The command, `<plugin>.<name>`; leave out to list them.'),
        params: z
          .record(z.string(), z.unknown())
          .optional()
          .describe("The command's input, as the plugin documents it."),
      },
      run: async ({ command, params }, caller) => {
        const allowed = plugins().filter((plugin) =>
          mayRunPlugin(caller.level, plugin.access),
        );
        if (!command) {
          return ok({
            commands: allowed.flatMap((plugin) =>
              plugin.manifest.commands.map((each) => ({
                command: pluginCommandId(plugin.manifest.id, each.name),
                title: each.title,
                plugin: plugin.manifest.name,
              })),
            ),
          });
        }
        const named = splitPluginCommandId(command);
        const plugin = plugins().find(
          (each) => each.manifest.id === named?.plugin,
        );
        if (
          !named ||
          !plugin?.manifest.commands.some((c) => c.name === named.name)
        )
          throw new Error(
            `No plugin command ${command}. Call plugins_run without a command to list them.`,
          );
        if (plugin.access === 'off')
          throw new Error(
            `${plugin.manifest.name} is off. The user can turn it on in Settings › Access.`,
          );
        if (!allowed.includes(plugin))
          throw new Error(
            `${plugin.manifest.name} may change data, and this client may only read. The user can allow this client to change things in Settings › Access.`,
          );
        const result = await deps.commands.run(
          'plugins.run',
          { command, ...(params ? { params } : {}) },
          null,
        );
        return ok({ status: 'done', result: result ?? null });
      },
    }),
  ];
}
