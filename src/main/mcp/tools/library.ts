// Recipes and chats: what the user keeps in Relay beside their issues. Reads
// are open to every client; writes are ordinary write tools (approval when
// on, so an approved one is the user's action and undoable), since a client
// can't take back what it replaced or removed.

import { z } from 'zod';
import { newRecipeId, normalizeRecipe } from '../../../shared/recipes';
import type { McpToolDef } from '../types';
import { ok, read, tool, writeOrAsk, type McpToolDeps } from './shared';

/** Most chats a list returns. */
const MAX_CHATS = 200;

const ids = (what: string) =>
  z.array(z.string().min(1)).min(1).max(20).describe(`${what}; at most 20.`);

export function libraryTools(deps: McpToolDeps): McpToolDef[] {
  return [
    tool({
      name: 'recipes_list',
      mode: 'read',
      description:
        "Lists the Assistant's recipes: what each one asks and reads, where it's offered and where its answer goes.",
      input: {},
      run: () => ok(read(deps, 'recipes', {})),
    }),
    tool({
      name: 'recipes_save',
      mode: 'write',
      description:
        'Saves a recipe, shaped as recipes_list returns one: updates the one with its id, or adds a new one when the id is left out or unknown. May wait for approval.',
      input: {
        recipe: z
          .object({ id: z.string().optional() })
          .passthrough()
          .describe('The recipe, whole.'),
      },
      run: ({ recipe }, caller) => {
        const given = { ...recipe, id: recipe.id ?? newRecipeId() };
        const clean = normalizeRecipe({ updatedAt: Date.now(), ...given });
        if (!clean) throw new Error('That is not a valid recipe.');
        const known = read(deps, 'recipes', {}).data.some(
          (stored) => stored.id === clean.id,
        );
        return writeOrAsk(deps, caller, {
          tool: 'recipes_save',
          args: { recipe },
          call: {
            mutation: known ? 'recipeSave' : 'recipeCreate',
            params: { recipe: clean },
          },
          summary: `${known ? 'Change' : 'Add'} the recipe “${clean.name}”`,
        });
      },
    }),
    tool({
      name: 'recipes_delete',
      mode: 'write',
      description: 'Deletes recipes by id. May wait for approval.',
      input: { ids: ids('Recipe ids, as recipes_list returns them') },
      run: ({ ids }, caller) =>
        writeOrAsk(deps, caller, {
          tool: 'recipes_delete',
          args: { ids },
          call: { mutation: 'recipeDelete', params: { ids } },
          summary:
            ids.length === 1
              ? 'Delete a recipe'
              : `Delete ${ids.length} recipes`,
        }),
    }),
    tool({
      name: 'chats_list',
      mode: 'read',
      description:
        "Lists the user's chats with the Assistant, most recently updated first: each one's title, group (chats, or scheduled: started by a rule), the issues it tags (`conversation.tags`; `target`: the one its recipes and drafts are for), its scope and its last message. `mentions` lists only the chats that tag an issue. chats_get reads one.",
      input: {
        mentions: z
          .string()
          .min(1)
          .optional()
          .describe('An issue key: only the chats that tag it (#PAY-12).'),
        limit: z
          .number()
          .int()
          .min(1)
          .max(MAX_CHATS)
          .optional()
          .describe(`How many; 50 by default, at most ${MAX_CHATS}.`),
      },
      run: ({ mentions, limit }) => {
        const { data, syncedAt } = read(
          deps,
          'conversations',
          mentions
            ? { filter: { mentions: mentions.trim().toUpperCase() } }
            : {},
        );
        return ok({ chats: data.slice(0, limit ?? 50), syncedAt });
      },
    }),
    tool({
      name: 'chats_get',
      mode: 'read',
      description:
        'One chat with the Assistant and its messages, by id from chats_list.',
      input: { id: z.string().min(1).describe('The chat id.') },
      run: ({ id }) => {
        const { data } = read(deps, 'conversation', { id });
        if (!data) throw new Error(`No chat ${id}. chats_list lists them.`);
        return ok(data);
      },
    }),
    tool({
      name: 'chats_delete',
      mode: 'write',
      description: 'Deletes chats by id. May wait for approval.',
      input: { ids: ids('Chat ids, from chats_list') },
      run: ({ ids }, caller) =>
        writeOrAsk(deps, caller, {
          tool: 'chats_delete',
          args: { ids },
          call: { mutation: 'conversationDelete', params: { ids } },
          summary:
            ids.length === 1 ? 'Delete a chat' : `Delete ${ids.length} chats`,
        }),
    }),
  ];
}
