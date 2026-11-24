import type { Skill } from '../../shared/skills';
import { readOnce } from './client';
import { useDataQuery, type ReadResult } from './useDataQuery';
import { NO_PARAMS } from '../../shared/data/params';

/** Every skill, in list order. */
export function useSkills(): ReadResult<Skill[]> {
  return useDataQuery('skills', NO_PARAMS);
}

/** Every skill, in list order, read once (outside a component: a menu opening). */
export const readSkills = () => readOnce('skills', {});
