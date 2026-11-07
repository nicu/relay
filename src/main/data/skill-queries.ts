// Skill reads (query `skills`): every skill in list order, from the
// `skills` table (0021_skills.sql), the defaults seeded on the first read.
// Local only, so `syncedAt` is null. docs/skills.md.

import { createSkillsRepository } from '../db/skills';
import type { Database } from '../db/database';
import type { Queries } from './queries';

export type SkillQueries = Pick<Queries, 'skills'>;

export function createSkillQueries(deps: { db: Database }): SkillQueries {
  const repo = createSkillsRepository(deps.db);
  return {
    skills: () => ({ data: repo.list(), syncedAt: null }),
  };
}
