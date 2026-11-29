// Assistant skills (local only, undoable; docs/assistant.md). A skill is
// taken as given and normalised by the write (`normalizeSkill`), so the
// door lets through whatever that would turn into one.

import { z } from 'zod';
import { windowOnly } from '../../access';
import { command, mutation, noInput, query, typed } from '../../operations';
import { topics } from '../../data/topics';
import type { Skill, SkillsImportPreview } from '../../skills';

/** Normalised by the write (`normalizeSkill`), as before. */
const skill = typed<Skill>();

const touched = [topics.skills()];

// Assistant v2: skills. Data changes are mutations (`skill*`); these
// are the files (main) and the Skills page's actions (window).
export const SKILL_COMMANDS = {
  /** Saves skills to a JSON file the user picks (all when `ids` is absent). */
  'skills.export': command({
    host: 'main',
    title: 'Export skills…',
    palette: { section: 'skills', keywords: 'save file json' },
    input: z.object({ ids: z.array(z.string()).optional() }).optional(),
  }),
  /** Asks for a skills file and returns its skills, each marked against the current list. */
  'skills.readImport': command({
    host: 'main',
    title: 'Read skills file',
    input: noInput,
    output: typed<SkillsImportPreview | null>(),
  }),
  /** Window (Skills page): puts the defaults back as shipped (`skillRestoreDefaults`). */
  'skills.restoreDefaults': command({
    host: 'window',
    title: 'Restore default skills',
    palette: { section: 'skills', keywords: 'reset built-in' },
    input: noInput,
  }),
  /** Window (Skills page): removes every default (`skillStartClean`), after a confirm. */
  'skills.startClean': command({
    host: 'window',
    title: 'Start clean (remove default skills)…',
    palette: { section: 'skills', keywords: 'reset built-in empty' },
    input: noInput,
  }),
};

export const SKILL_MUTATIONS = {
  /** Adds a skill (its id made by the caller) at the end of the list. */
  skillCreate: mutation({
    access: 'setup',
    input: z.object({ skill }),
    touches: touched,
  }),
  /** Updates an existing skill; an unknown id is skipped (deleted meanwhile). */
  skillSave: mutation({
    access: 'setup',
    input: z.object({ skill }),
    touches: touched,
  }),
  skillDelete: mutation({
    access: 'setup',
    input: z.object({ ids: z.array(z.string()) }),
    touches: touched,
  }),
  /** Copies a skill right below it, under `newId`. */
  skillDuplicate: mutation({
    access: windowOnly('setup', 'library'),
    input: z.object({ id: z.string(), newId: z.string() }),
    touches: [topics.skills()],
  }),
  /** The whole list's new order, by id. */
  skillReorder: mutation({
    access: windowOnly('setup', 'library'),
    input: z.object({ ids: z.array(z.string()) }),
    touches: [topics.skills()],
  }),
  /** Puts back every default as shipped: missing ones return, changed ones reset. */
  skillRestoreDefaults: mutation({
    access: windowOnly('setup', 'library'),
    input: z.object({}),
    touches: [topics.skills()],
  }),
  /** Removes every default skill (Start clean); the user's own stay. */
  skillStartClean: mutation({
    access: windowOnly('setup', 'library'),
    input: z.object({}),
    touches: [topics.skills()],
  }),
  /** Adds or replaces skills from an imported file, by id; only `ids` of them when given. */
  skillsImport: mutation({
    access: windowOnly('setup', 'library'),
    input: z.object({
      skills: z.array(skill),
      ids: z.array(z.string()).optional(),
    }),
    touches: [topics.skills()],
  }),
};

export const SKILL_QUERIES = {
  /** Every skill, in list order. */
  skills: query({
    worker: true,
    access: 'read',
    input: z.object({}),
    output: typed<Skill[]>(),
    reads: ['skill_defaults_removed', 'skills'],
    topic: () => topics.skills(),
  }),
};
