import type { ProjectRef } from '../../shared/projects';
import type { PickerGroupView } from '../presenters/RuleValuePickerPresenter';
import { useChecklistSearch } from './useChecklistSearch';

/**
 * A checklist of projects with a search over it (the Projects setup step,
 * Settings › Projects): what the search shows, toggling one, and All / None
 * on what it shows. `onChange` gets the whole set of checked keys.
 */
export function useProjectChecklist(
  projects: readonly ProjectRef[],
  checked: ReadonlySet<string>,
  onChange: (keys: Set<string>) => void,
) {
  const { shows, search, list } = useChecklistSearch();

  const shown = projects.filter((project) => shows(project.key, project.name));
  const toggle = (key: string) => {
    const next = new Set(checked);
    if (!next.delete(key)) next.add(key);
    onChange(next);
  };
  // All and None act on what the search shows.
  const setShown = (on: boolean) => {
    const next = new Set(checked);
    for (const project of shown)
      if (on) next.add(project.key);
      else next.delete(project.key);
    onChange(next);
  };

  const groups: PickerGroupView[] = [
    {
      options: shown.map((project) => ({
        id: project.key,
        label: project.name,
        meta: project.key,
        checked: checked.has(project.key),
      })),
    },
  ];
  const count = projects.filter((project) => checked.has(project.key)).length;

  return {
    search,
    /** For `PickerListContainer`. */
    list: { ...list, groups, onToggle: toggle },
    count: `${count} of ${projects.length} projects`,
    onAll: () => setShown(true),
    onNone: () => setShown(false),
  };
}
