// The toolsets a turn holds (docs/assistant.md › Toolsets): the tools of
// those it starts with are offered; `load_toolset` adds another's, its
// text the call's result, so what was already sent stays as it was.

import { dynamicTool, jsonSchema, type ToolSet } from 'ai';
import {
  LOAD_TOOLSET,
  TOOLSETS,
  toolsetOf,
  toolsetText,
  type Toolset,
} from '../../shared/toolsets';

/**
 * Of `tools` (every one the turn allows), those offered: the ones outside
 * every toolset (code tools), those of the toolsets it starts with, and
 * `load_toolset` (added to `tools`) while any other has a tool here.
 * `takeLoaded` hands over the tools loaded since it was last asked, for a
 * provider that announces them (Claude's `tool_addition`).
 */
export function holdToolsets(
  tools: ToolSet,
  start: readonly string[],
  /** Every toolset: the app's and those the turn's tools bring (a plugin's). */
  sets: readonly Toolset[] = TOOLSETS,
) {
  const loaded = new Set(start);
  const inTools = (set: Toolset) =>
    [...set.tools, ...(set.assistantTools ?? [])].filter(
      (name) => name in tools,
    );
  const active = new Set(
    Object.keys(tools).filter((name) => {
      const set = toolsetOf(name, sets);
      return !set || loaded.has(set.id);
    }),
  );
  const loadable = sets.filter(
    (set) => !loaded.has(set.id) && inTools(set).length > 0,
  );
  let fresh: string[] = [];

  if (loadable.length > 0) {
    tools[LOAD_TOOLSET] = dynamicTool({
      description:
        'Loads a toolset by name (the list under "More tools"): its tools are yours from the next step, and it says what its data means. Load one before saying something can\'t be done.',
      inputSchema: jsonSchema({
        type: 'object',
        properties: {
          name: {
            type: 'string',
            enum: loadable.map((set) => set.id),
            description: 'The toolset, e.g. comments.',
          },
        },
        required: ['name'],
      }),
      execute: (input) => {
        const name = (input as { name?: unknown }).name;
        const set = loadable.find((one) => one.id === name);
        if (!set) {
          return Promise.resolve(
            `No toolset named ${String(name)}. These can be loaded: ${loadable.map((one) => one.id).join(', ')}.`,
          );
        }
        if (loaded.has(set.id)) {
          return Promise.resolve(`${set.title} is loaded already.`);
        }
        loaded.add(set.id);
        const names = inTools(set);
        for (const one of names) active.add(one);
        fresh = [...fresh, ...names];
        return Promise.resolve(
          `${toolsetText(set)}\n\nIts tools are yours now: ${names.join(', ')}.`,
        );
      },
    });
    active.add(LOAD_TOOLSET);
  }

  return {
    /** The tools offered now, growing as toolsets load. */
    active,
    takeLoaded: () => {
      const taken = fresh;
      fresh = [];
      return taken;
    },
  };
}
