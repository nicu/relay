import { useEffect } from 'react';
import {
  FILTER_FIELDS,
  type FilterField,
  type IssueFilters,
} from '../../shared/issue-filters';
import { runCommand } from './useCommands';
import { useStore } from './useStore';

const NO_FILTERS: IssueFilters = {};

/**
 * A view's filters (`epic:ONE-12`, `my-work`): the `issues.filters` store,
 * each change an undoable command (`issues.setFilter`, `issues.resetFilters`)
 * kept across launches. A field takes several values (any of them), or one
 * for a field that takes one (a date window).
 */
export function useIssueFilters(viewId: string) {
  const filters = useStore('issues.filters')[viewId] ?? NO_FILTERS;

  const set = (field: FilterField, values: string[]) =>
    void runCommand('issues.setFilter', { view: viewId, field, values });
  /** A value on or off; a one-value field takes it in place of its value. */
  const toggle = (field: FilterField, value: string) => {
    const now = filters[field] ?? [];
    const single = FILTER_FIELDS.find((info) => info.field === field)?.single;
    set(
      field,
      now.includes(value)
        ? now.filter((other) => other !== value)
        : single
          ? [value]
          : [...now, value],
    );
  };
  const clear = () => void runCommand('issues.resetFilters', { view: viewId });

  return { filters, set, toggle, clear };
}

/**
 * Filters kept in this window's storage before they moved to the
 * `issues.filters` store (an epic's people, the first field filters): moved
 * over once, not as undo steps. Mount once per window.
 */
export function useMoveOldFilters() {
  useEffect(() => {
    const take = <T>(key: string): T | null => {
      try {
        const raw = localStorage.getItem(key);
        localStorage.removeItem(key);
        return raw === null ? null : (JSON.parse(raw) as T);
      } catch {
        return null;
      }
    };
    const people = take<Record<string, string[]>>('relay.epic.people') ?? {};
    for (const [epic, values] of Object.entries(people)) {
      void runCommand('issues.setFilter', {
        view: `epic:${epic}`,
        field: 'assignee',
        values,
        quiet: true,
      });
    }
    const fields =
      take<Record<string, IssueFilters>>('relay.issueFilters') ?? {};
    for (const [view, filters] of Object.entries(fields)) {
      for (const [field, values] of Object.entries(filters)) {
        void runCommand('issues.setFilter', {
          view,
          field: field as FilterField,
          values: values ?? [],
          quiet: true,
        });
      }
    }
  }, []);
}
