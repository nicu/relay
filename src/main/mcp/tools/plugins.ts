// Plugins (docs/plugins.md › Commands are tools): each command of a plugin
// that's on is a tool of its own, `<plugin>_<command>` (`worklogs_csv_export`),
// taking the input its manifest describes and doing what its `effect` says,
// for a caller at least as trusted as the plugin (`mayRunPlugin`). It runs
// through `plugins.run`, as a click or ⌘K does; one that changes Jira or the
// user's setup asks first while Ask before changes is on. The plugin is its
// own toolset: its tools load together.

import { z, type ZodRawShape, type ZodTypeAny } from 'zod';
import { EFFECT_ASKS, mayRunPlugin } from '../../../shared/access';
import {
  pluginCommandId,
  pluginToolName,
  type PluginInfo,
  type PluginInputSchema,
} from '../../../shared/plugins/manifest';
import type { McpToolDef } from '../types';
import { ok, tool, writeOrAsk, type McpToolDeps } from './shared';

/** A command's input schema as the tool's arguments. */
export function inputShape(input: PluginInputSchema | undefined): ZodRawShape {
  const shape: Record<string, ZodTypeAny> = {};
  for (const [name, property] of Object.entries(input?.properties ?? {})) {
    let field: ZodTypeAny;
    switch (property.type) {
      case 'number':
        field = z.number();
        break;
      case 'integer':
        field = z.number().int();
        break;
      case 'boolean':
        field = z.boolean();
        break;
      case 'array':
        field = z.array(z.string());
        break;
      default:
        field = property.enum?.length
          ? z.enum(property.enum as [string, ...string[]])
          : z.string();
    }
    if (property.description) field = field.describe(property.description);
    shape[name] = input?.required?.includes(name) ? field : field.optional();
  }
  return shape;
}

/** The tools of every plugin that's on, one per command. */
export function pluginTools(
  deps: McpToolDeps,
  plugins: readonly PluginInfo[],
): McpToolDef[] {
  return plugins
    .filter((plugin) => plugin.access !== 'off')
    .flatMap((plugin) => {
      const { manifest } = plugin;
      const about = manifest.about ?? manifest.description;
      const toolset = {
        id: `plugin:${manifest.id}`,
        title: manifest.name,
        line: manifest.description,
        about,
      };
      return manifest.commands.map((command) => {
        const name = pluginToolName(manifest.id, command.name);
        const id = pluginCommandId(manifest.id, command.name);
        return tool({
          name,
          description: `${command.title} (the ${manifest.name} plugin). ${about}`,
          input: inputShape(command.input),
          effect: command.effect,
          toolset,
          run: async (args, caller) => {
            if (!mayRunPlugin(caller.level, plugin.access))
              throw new Error(
                `${manifest.name} may change data, and this client may only read. The user can allow changes in Settings › Access.`,
              );
            const call = {
              command: 'plugins.run' as const,
              params: { command: id, params: args, origin: 'tool' as const },
            };
            // What changes nothing runs at once; the rest asks by its effect.
            if (!EFFECT_ASKS[command.effect]) {
              const result = await deps.commands.run(
                'plugins.run',
                call.params,
                null,
              );
              return ok({ status: 'done', result: result ?? null });
            }
            return writeOrAsk(deps, caller, {
              tool: name,
              args,
              call,
              summary: `${command.title} (${manifest.name})`,
              effect: command.effect,
            });
          },
        });
      });
    });
}
