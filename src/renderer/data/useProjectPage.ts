import type { ProjectPage } from '../../shared/data/queries';
import { useDataQuery, type ReadResult } from './useDataQuery';

/**
 * What a project's issues add up to (its own list and its epics'): progress,
 * releases, epics and the figures under its title.
 */
export function useProjectPage(key: string): ReadResult<ProjectPage> {
  return useDataQuery('projectPage', { key });
}
