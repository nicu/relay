// Skill reads (query `skills`): every skill in list order, from the
// `skills` table (0021_skills.sql). A pure read (the defaults are seeded as
// the account opens), so the read worker answers it too. Local only, so
// `syncedAt` is null. docs/skills.md.

import type { SkillsRepository } from '../db/skills';
import type { Queries } from './queries';

export type SkillQueries = Pick<Queries, 'skills'>;

export function createSkillQueries({
  skills,
}: {
  skills: Pick<SkillsRepository, 'list'>;
}): SkillQueries {
  return {
    skills: () => ({ data: skills.list(), syncedAt: null }),
  };
}
