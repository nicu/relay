import { useMemo, type MouseEvent } from 'react';
import type { TabsView } from '../../shared/tabs';
import type {
  ProjectNavItem,
  SidebarRow,
  SidebarSection,
} from '../presenters/SidebarRowPresenter';
import {
  foldAllProjects,
  foldsFrom,
  foldsHolding,
  sidebarExpanded,
} from '../view-models/sidebar';
import { runCommand, useCommandHandler } from './useCommands';
import { usePersistentState } from './usePersistentState';
import { readStore } from './useStore';

/**
 * What's folded in the sidebar's tree: sections and projects per window, a
 * group's fold in the tabs store.
 */
export function useSidebarFolds(
  view: TabsView,
  projects: ProjectNavItem[],
  showEpics: boolean,
) {
  const [folded, setFolded] = usePersistentState<SidebarSection[]>(
    'relay.sidebarFolded',
    [],
  );
  const [foldedProjects, setFoldedProjects] = usePersistentState<string[]>(
    'relay.sidebarFoldedProjects',
    [],
  );

  // After an undo: unfold the sections and groups holding the tabs it
  // brought back, so they're in view.
  useCommandHandler('tabs.reveal', ({ keys }) => {
    // Read now: the undo's change may not have rendered yet.
    const { sections, groups } = foldsHolding(readStore('issues.tabs'), keys);
    setFolded((current) => current.filter((id) => !sections.includes(id)));
    for (const { id } of groups) {
      void runCommand('tabs.updateGroup', { id, collapsed: false });
    }
  });

  // Projects' Collapse All and Expand All: the rows' own folds, so they
  // persist as one row's chevron does.
  const foldAll = (fold: boolean) => {
    const next = foldAllProjects(
      { sections: folded, projects: foldedProjects },
      projects,
      fold,
    );
    setFolded([...next.sections]);
    setFoldedProjects([...next.projects]);
  };
  const canFold =
    showEpics && projects.some((project) => project.epics.length > 0);
  useCommandHandler('sidebar.collapseAll', () => foldAll(true), canFold);
  useCommandHandler('sidebar.expandAll', () => foldAll(false), canFold);

  const expanded = useMemo(
    () =>
      sidebarExpanded(
        { sections: folded, projects: foldedProjects },
        view.groups,
        projects,
      ),
    [folded, view.groups, projects, foldedProjects],
  );

  const onExpandedChange = (next: ReadonlySet<string>) => {
    const folds = foldsFrom(next, view.groups, projects);
    setFolded(folds.sections);
    setFoldedProjects(folds.projects);
    for (const group of folds.groups) {
      void runCommand('tabs.updateGroup', group);
    }
  };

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
