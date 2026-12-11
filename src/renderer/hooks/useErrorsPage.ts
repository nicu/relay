import { useEffect, useMemo } from 'react';
import {
  ERROR_SOURCE_LABELS,
  errorActions,
  type ErrorEntry,
} from '../../shared/errors';
import { useErrors } from '../data/useErrors';
import {
  errorsFilterSource,
  type ErrorsFilter,
} from '../view-models/errorsPage';
import { useCommandEntry } from './useCommandEntry';
import { runCommand, useCommandHandler } from './useCommands';
import { useMenuButton, type MenuEntry } from './useContextMenu';
import { useEntityListPage } from './useEntityListPage';
import { useListFilter } from './useListFilter';
import { useStore } from './useStore';

const idOf = (entry: ErrorEntry) => String(entry.id);

/** What each action on an error runs: always a command, by name. */
export const errorCommands = {
  openIssue: (entry: ErrorEntry) => {
    const { issue } = errorActions(entry);
    if (issue) void runCommand('issues.open', { key: issue });
  },
  retry: (entry: ErrorEntry) => {
    const { opId } = errorActions(entry);
    if (opId !== null) void runCommand('outbox.retry', { id: opId });
  },
  discard: (entry: ErrorEntry) => {
    const { opId } = errorActions(entry);
    if (opId !== null) void runCommand('outbox.discard', { id: opId });
  },
  restartPlugin: (entry: ErrorEntry) => {
    const { plugin } = errorActions(entry);
    if (plugin) void runCommand('plugins.restart', { plugin });
  },
  copy: (entry: ErrorEntry) => void runCommand('errors.copy', { id: entry.id }),
  delete: (entries: readonly ErrorEntry[]) =>
    void runCommand('errors.delete', { ids: entries.map((e) => e.id) }),
};

/**
 * The Errors page's state and handlers, on the list pages' hook
 * (`useEntityListPage`): the filtered list, the open error (the panel's),
 * several selected (⇧ or ⌘ click, ⇧↑↓, ⌘A), ⌘C copying the details, the
 * error commands (⌘K › the error), the row and header menus. Showing the
 * page marks every error seen.
 */
export function useErrorsPage() {
  const entry = useCommandEntry();
  const [filter, setFilter] = useListFilter<ErrorsFilter>('errors');
  const errors = useErrors(errorsFilterSource(filter));
  const unseen = useStore('errors.unseen');
  const errorsMenu = useMenuButton();
  const all = useMemo(() => errors.data?.items ?? [], [errors.data]);

  const page = useEntityListPage<ErrorEntry>({
    page: 'errors',
    all,
    shown: all,
    idOf,
    status: errors.status,
    multiple: true,
    activate: errorCommands.openIssue,
    keys: { 'errors.copySelected': errorCommands.copy },
    palette: (current, picked) => ({
      kinds: ['error'],
      count: picked.length,
      title: picked.length > 1 ? `${picked.length} errors` : current.message,
      issueKeys: [],
    }),
    // A short heading: the message is the panel's, and too long for a menu.
    header: (target) => {
      const source = ERROR_SOURCE_LABELS[target.source];
      return target.key ? `${target.key} · ${source}` : source;
    },
    menu: (target) => {
      const can = errorActions(target);
      const rows: MenuEntry[] = [];
      if (can.issue)
        rows.push(
          entry('errors.openIssue', undefined, { label: `Open ${can.issue}` }),
        );
      // Open | Retry | Discard change | Restart plugin | Copy (a separator
      // that ends up first, last or doubled is dropped as the menu draws).
      if (can.opId !== null) {
        rows.push(
          { separator: true },
          entry('errors.retryChange'),
          { separator: true },
          entry('errors.discardChange'),
        );
      }
      if (can.plugin)
        rows.push({ separator: true }, entry('errors.restartPlugin'));
      rows.push({ separator: true }, entry('errors.copySelected'));
      return rows;
    },
    remove: {
      command: 'errors.deleteSelected',
      run: errorCommands.delete,
      many: (count) => `Delete ${count} Errors`,
    },
  });
  const { current } = page;
  const actions = current ? errorActions(current) : null;

  // Shown: whatever arrives while it shows is seen.
  useEffect(() => {
    if (unseen > 0) void runCommand('errors.markSeen', undefined);
  }, [unseen]);

  const on = (run: (e: ErrorEntry) => void) => () => {
    if (current) run(current);
  };
  useCommandHandler(
    'errors.openIssue',
    on(errorCommands.openIssue),
    !!actions?.issue,
  );
  useCommandHandler(
    'errors.retryChange',
    on(errorCommands.retry),
    actions?.opId != null,
  );
  useCommandHandler(
    'errors.discardChange',
    on(errorCommands.discard),
    actions?.opId != null,
  );
  useCommandHandler(
    'errors.restartPlugin',
    on(errorCommands.restartPlugin),
    !!actions?.plugin,
  );
  useCommandHandler('errors.copySelected', on(errorCommands.copy), !!current);

  // The header's menu: what acts on all of them.
  const openErrorsMenu = () => void errorsMenu.show([entry('errors.clear')]);

  return {
    ...page,
    errors,
    all,
    filter,
    setFilter,
    errorsMenu,
    openErrorsMenu,
  };
}

export type ErrorsPage = ReturnType<typeof useErrorsPage>;
