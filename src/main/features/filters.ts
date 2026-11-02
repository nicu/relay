// Each issue view's filters (an epic's page, My work; docs/epic-page.md ›
// Filters): the `issues.filters` store, kept in settings. A change from a
// window is an undo step, as a tab change is; undo goes back to the page it
// was made on.

import {
  fieldLabel,
  normalizeFilters,
  type FiltersByView,
  type IssueFilters,
} from '../../shared/issue-filters';
import type { AppContext } from '../core/context';
import type { CommandContext } from '../core/commands';
import type { RecordUndo } from '../data/mutations';
import { isEqual } from '../../shared/equal';

export function registerFilters(context: AppContext, record: RecordUndo) {
  const { commands, stores, settings } = context;
  const stored = settings.get('issues.filters') ?? {};
  let state: FiltersByView = Object.fromEntries(
    Object.entries(stored).map(([view, filters]) => [
      view,
      normalizeFilters(filters),
    ]),
  );
  stores.define('issues.filters', state);

  const save = (view: string, filters: IssueFilters) => {
    const { [view]: _dropped, ...rest } = state;
    state =
      Object.keys(filters).length > 0 ? { ...rest, [view]: filters } : rest;
    settings.set('issues.filters', state);
    stores.set('issues.filters', state);
  };

  /** Sets a view's filters; from a window, as an undo step. */
  const change = (
    origin: Pick<CommandContext, 'window'>,
    view: string,
    next: IssueFilters,
    words: { label: string; done: string },
  ) => {
    const before = state[view] ?? {};
    if (isEqual(before, next)) return;
    if (!origin.window) {
      save(view, next);
      return;
    }
    record(
      {
        ...words,
        capture: () => {
          const was = state[view] ?? {};
          return () => save(view, was);
        },
        apply: () => save(view, next),
      },
      [],
    );
  };

  commands.handle(
    'issues.setFilter',
    ({ view, field, values, quiet }, from) => {
      const origin = quiet ? { window: null } : from;
      const current = state[view] ?? {};
      const next = normalizeFilters({ ...current, [field]: values });
      const name = fieldLabel(field).toLowerCase();
      change(
        origin,
        view,
        next,
        values.length === 0
          ? {
              label: `Remove the ${name} filter`,
              done: `Removed the ${name} filter`,
            }
          : { label: `Filter by ${name}`, done: `Filtered by ${name}` },
      );
    },
  );

  commands.handle('issues.resetFilters', ({ view }, origin) =>
    change(
      origin,
      view,
      {},
      {
        label: 'Clear filters',
        done: 'Cleared filters',
      },
    ),
  );
}
