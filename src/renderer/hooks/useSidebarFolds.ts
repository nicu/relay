import { useMemo, type MouseEvent } from 'react';
import type { TreeNode } from '../../shared/tree';
import {
  type ProjectNavItem,
  type SidebarRow,
  type SidebarSection,
  foldAllUnder,
  foldsAll,
  foldsFrom,
  sidebarExpanded,
} from '../view-models/sidebar';
import { useCommandHandler } from './useCommands';
import { usePersistentState } from './usePersistentState';

/** What's folded in the sidebar's tree: sections and projects, per window. */
export function useSidebarFolds(
  projects: ProjectNavItem[],
  roots: readonly TreeNode<SidebarRow>[],
) {
  const [folded, setFolded] = usePersistentState<SidebarSection[]>(
    'relay.sidebarFolded',
    [],
  );
  const [foldedProjects, setFoldedProjects] = usePersistentState<string[]>(
    'relay.sidebarFoldedProjects',
    [],
  );

  const [hiddenOpen, setHiddenOpen] = usePersistentState<boolean>(
    'relay.sidebarHiddenProjectsOpen',
    false,
  );

  const expanded = useMemo(
    () =>
      sidebarExpanded(
        { sections: folded, projects: foldedProjects, hiddenOpen },
        projects,
      ),
    [folded, projects, foldedProjects, hiddenOpen],
  );

  const onExpandedChange = (next: ReadonlySet<string>) => {
    const folds = foldsFrom(next, projects);
    setFolded(folds.sections);
    setFoldedProjects(folds.projects);
    setHiddenOpen(folds.hiddenOpen);
  };

  // Collapse All and Expand All, on a row or every section: the rows' own
  // folds, so they persist as one row's chevron does.
  const canFold = roots.some(foldsAll);
  useCommandHandler(
    'sidebar.collapseAll',
    (params) =>
      onExpandedChange(foldAllUnder(roots, expanded, false, params?.key)),
    canFold,
  );
  useCommandHandler(
    'sidebar.expandAll',
    (params) =>
      onExpandedChange(foldAllUnder(roots, expanded, true, params?.key)),
    canFold,
  );

  // A project's row opens its page; its arrow folds its epics.
  const onItemMouseDown = (row: SidebarRow, event: MouseEvent) => {
    if (row.kind !== 'project' || event.button !== 0) return false;
    if (!(event.target as Element).closest('[data-fold]')) return false;
    setFoldedProjects((was) =>
      was.includes(row.key)
        ? was.filter((key) => key !== row.key)
        : [...was, row.key],
    );
    return true;
  };

  return { expanded, onExpandedChange, onItemMouseDown };
}
