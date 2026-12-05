// Skills and chats: what the user keeps in Relay beside their issues. Reads
// are open to every client; writes are ordinary write tools (approval when
// on, so an approved one is the user's action and undoable), since a client
// can't take back what it replaced or removed.

import { z } from 'zod';
import { newSkillId, normalizeSkill } from '../../../shared/skills';
import type { McpToolDef } from '../types';
import {
  CONVERSATION_MUTATIONS,
  CONVERSATION_QUERIES,
} from '../../../shared/features/conversations/operations';
import { SKILL_MUTATIONS } from '../../../shared/features/skills/operations';
import {
  fieldsOf,
  ok,
  read,
  tool,
  writeOrAsk,
  type McpToolDeps,
} from './shared';

/** Most chats a list returns. */
const MAX_CHATS = 200;

const ids = (what: string) =>
  z.array(z.string().min(1)).min(1).max(20).describe(`${what}; at most 20.`);

export function libraryTools(deps: McpToolDeps): McpToolDef[] {
  return [
    tool({
      name: 'list_skills',
      effect: 'read',
      description:
        "Lists the Assistant's skills: what each one asks and reads, where it's offered and where its answer goes.",
      input: {},
      run: () => ok(read(deps, 'skills', {})),
    }),
    tool({
      name: 'save_skill',
      calls: ['skillCreate', 'skillSave'],
      description:
        'Saves a skill, shaped as list_skills returns one: updates the one with its id, or adds a new one when the id is left out or unknown. May wait for approval.',
      input: {
        skill: z
          .object({ id: z.string().optional() })
          .passthrough()
          .describe('The skill, whole.'),
      },
      run: ({ skill }, caller) => {
        const given = { ...skill, id: skill.id ?? newSkillId() };
        const clean = normalizeSkill({ updatedAt: Date.now(), ...given });
        if (!clean) throw new Error('That is not a valid skill.');
        const known = read(deps, 'skills', {}).data.some(
          (stored) => stored.id === clean.id,
        );
        return writeOrAsk(deps, caller, {
          tool: 'save_skill',
          args: { skill },
          call: {
            mutation: known ? 'skillSave' : 'skillCreate',
            params: { skill: clean },
          },
          summary: `${known ? 'Change' : 'Add'} the skill “${clean.name}”`,
        });
      },
    }),
    tool({
      name: 'delete_skills',
      calls: ['skillDelete'],
      description: 'Deletes skills by id. May wait for approval.',
      input: fieldsOf(SKILL_MUTATIONS.skillDelete, {
        ids: ids('Skill ids, as list_skills returns them'),
      }),
      run: ({ ids }, caller) =>
        writeOrAsk(deps, caller, {
          tool: 'delete_skills',
          args: { ids },
          call: { mutation: 'skillDelete', params: { ids } },
          summary:
            ids.length === 1 ? 'Delete a skill' : `Delete ${ids.length} skills`,
        }),
    }),
    tool({
      name: 'list_chats',
      effect: 'read',
      description:
        "Lists the user's chats with the Assistant, most recently updated first: each one's title, group (chats, or scheduled: started by a rule), the issues it tags (`conversation.tags`; `target`: the one its skills and drafts are for), its scope and its last message. `mentions` lists only the chats that tag an issue; `more` says more follow past `limit`. get_chat reads one.",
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
        const { data, syncedAt } = read(deps, 'conversations', {
          ...(mentions
            ? { filter: { mentions: mentions.trim().toUpperCase() } }
            : {}),
          limit: limit ?? 50,
        });
        return ok({ chats: data.items, more: data.more, syncedAt });
      },
    }),
    tool({
      name: 'get_chat',
      effect: 'read',
      description:
        'One chat with the Assistant and its messages, by id from list_chats.',
      input: fieldsOf(CONVERSATION_QUERIES.conversation, {
        id: z.string().min(1).describe('The chat id.'),
      }),
      run: ({ id }) => {
        const { data } = read(deps, 'conversation', { id });
        if (!data) throw new Error(`No chat ${id}. list_chats lists them.`);
        return ok(data);
      },
    }),
    tool({
      name: 'delete_chats',
      calls: ['conversationDelete'],
      description: 'Deletes chats by id. May wait for approval.',
      input: fieldsOf(CONVERSATION_MUTATIONS.conversationDelete, {
        ids: ids('Chat ids, from list_chats'),
      }),
      run: ({ ids }, caller) =>
        writeOrAsk(deps, caller, {
          tool: 'delete_chats',
          args: { ids },
          call: { mutation: 'conversationDelete', params: { ids } },
          summary:
            ids.length === 1 ? 'Delete a chat' : `Delete ${ids.length} chats`,
        }),
    }),
  ];
}
