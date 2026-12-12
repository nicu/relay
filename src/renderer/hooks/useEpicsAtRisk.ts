import { typeLead } from '../view-models/menuLeads';
import { epicsAtRisk } from '../../shared/project-roadmap';
import { openIssues } from './openIssues';
import { useCommandHandler } from './useCommands';
import { useContextMenu } from './useContextMenu';
import { menuOrigin } from './menuHost';
import { useProjectRoadmap } from './useProjectRoadmap';

/**
 * A project's epics projected past their target, latest first: how many,
 * and `epics.showAtRisk`, their menu (its toolbar's `At risk N`), one
 * picked opening its page.
 */
export function useEpicsAtRisk(projectKey: string) {
  const { page: read, roadmap } = useProjectRoadmap(projectKey);
  const openMenu = useContextMenu();
  const epics = new Map(
    read.data?.epics.map((entry) => [entry.epic.key, entry.epic]),
  );
  const rows = (roadmap ? epicsAtRisk(roadmap) : []).flatMap((row) => {
    const epic = epics.get(row.key);
    return epic ? [{ epic, weeksLate: row.weeksLate ?? 0 }] : [];
  });
  useCommandHandler(
    'epics.showAtRisk',
    () =>
      void openMenu(
        rows.map(({ epic, weeksLate }) => ({
          label: epic.summary,
          lead: typeLead('epic', 'Epic', epic.key),
          issueKey: epic.key,
          meta: `+${weeksLate} wk`,
          run: () => openIssues([epic.key]),
        })),
        menuOrigin(),
        { label: 'Epics at risk' },
      ),
    rows.length > 0,
  );
  return rows.length;
}
