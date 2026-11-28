// Assistant skills (local only, undoable; docs/assistant.md). A skill is
// taken as given and normalised by the write (`normalizeSkill`), so the
// door lets through whatever that would turn into one.

import { z } from 'zod';
import { mutation, query, typed } from '../../operations';
import { topics } from '../../data/topics';
import type { Skill } from '../../skills';

/** Normalised by the write (`normalizeSkill`), as before. */
const skill = typed<Skill>();

const touched = [topics.skills()];

export const SKILL_MUTATIONS = {
  /** Adds a skill (its id made by the caller) at the end of the list. */
  skillCreate: mutation({
    input: z.object({ skill }),
    touches: touched,
  }),
  /** Updates an existing skill; an unknown id is skipped (deleted meanwhile). */
  skillSave: mutation({
    input: z.object({ skill }),
    touches: touched,
  }),
  skillDelete: mutation({
    input: z.object({ ids: z.array(z.string()) }),
    touches: touched,
  }),
};

export const SKILL_QUERIES = {
  /** Every skill, in list order. */
  skills: query({
    input: z.object({}),
    output: typed<Skill[]>(),
    topic: () => topics.skills(),
  }),
};
