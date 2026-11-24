import { useEffect, useMemo, useState, type KeyboardEvent } from 'react';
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
import {
  useContextMenu,
  useMenuButton,
  type MenuEntry,
} from './useContextMenu';
import { selectError, useErrorsCursor } from './useErrorsCursor';
import { useListPageCursor } from './useListPageCursor';
import { usePaletteContext } from './usePaletteContext';
import { usePersistentState } from './usePersistentState';
import { usePlatform } from './usePlatform';
import { useStore } from './useStore';

const idOf = (entry: ErrorEntry) => String(entry.id);

/** What each action on an error runs: always a command, by name. */
export const errorCommands = {
  openIssue: (entry: ErrorEntry) => {
    const { issue } = errorActions(entry);
    if (issue) void runCommand('issue.open', { key: issue });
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
 * The Errors page's state and handlers: the filtered list, the cursor shown
 * in the panel, the selection (⇧ or ⌘ click, ⇧↑↓, ⌘A) and its commands
 * (⌘K › the error), the row and header menus. Showing the page marks every
 * error seen.
 */
export function useErrorsPage() {
  const { acceleratorFor } = usePlatform();
  const entry = useCommandEntry();
  const [filter, setFilter] = usePersistentState<ErrorsFilter>(
    'relay.errors.filter',
    'all',
  );
  const errors = useErrors(errorsFilterSource(filter));
  const cursor = useErrorsCursor();
  const unseen = useStore('errors.unseen');
  const openMenu = useContextMenu();
  const errorsMenu = useMenuButton();

  const all = useMemo(() => errors.data?.entries ?? [], [errors.data]);
  const current = all.find((e) => idOf(e) === cursor.current) ?? null;
  const actions = current ? errorActions(current) : null;

  // The selection, kept with the cursor as an issue list's: the open error
  // is among the selected; several selected keep it while it's one of them.
  const [selection, setSelection] = useState<ReadonlySet<string>>(() =>
    cursor.current ? new Set([cursor.current]) : new Set(),
  );
  const cursorId = cursor.current;
  useEffect(() => {
    if (!cursorId) return;
    setSelection((selected) =>
      selected.has(cursorId) ? selected : new Set([cursorId]),
    );
  }, [cursorId]);
  const onSelectionChange = (next: ReadonlySet<string>) => {
    // The list's Esc: back to the open one alone.
    if (next.size === 0) {
      setSelection(cursor.current ? new Set([cursor.current]) : new Set());
      return;
    }
    setSelection(next);
    const keep = cursor.current && next.has(cursor.current);
    if (!keep) selectError([...next][next.size - 1]);
  };
  /** The selected errors still listed, else the open one. */
  const picked = useMemo(() => {
    const listed = all.filter((e) => selection.has(idOf(e)));
    return listed.length > 0 ? listed : current ? [current] : [];
  }, [all, selection, current]);

  const { listRef } = useListPageCursor({
    all,
    shown: all,
    idOf,
    rowIndex: (id) => all.findIndex((e) => idOf(e) === id),
    current: cursor.current,
    status: errors.status,
    select: selectError,
  });

  // Shown: whatever arrives while it shows is seen.
  useEffect(() => {
    if (unseen > 0) void runCommand('errors.markSeen', undefined);
  }, [unseen]);

  usePaletteContext(
    current
      ? {
          kinds: ['error'],
          count: picked.length,
          title:
            picked.length > 1 ? `${picked.length} errors` : current.message,
          issueKeys: [],
        }
      : null,
  );

  const on = (run: (e: ErrorEntry) => void) => () => {
    if (current) run(current);
  };
  useCommandHandler(
    'errors.openIssue',
    on(errorCommands.openIssue),
    !!actions?.issue,
  );
  useCommandHandler(
    'errors.retry',
    on(errorCommands.retry),
    actions?.opId != null,
  );
  useCommandHandler(
    'errors.discard',
    on(errorCommands.discard),
    actions?.opId != null,
  );
  useCommandHandler(
    'errors.restartPlugin',
    on(errorCommands.restartPlugin),
    !!actions?.plugin,
  );
  useCommandHandler('errors.copySelected', on(errorCommands.copy), !!current);
  useCommandHandler(
    'errors.deleteSelected',
    () => errorCommands.delete(picked),
    picked.length > 0,
  );

  /** What can be done about an error, as menu entries. */
  const entriesFor = (target: ErrorEntry): MenuEntry[] => {
    const can = errorActions(target);
    return [
      ...(can.issue
        ? [
            {
              label: `Open ${can.issue}`,
              run: () => errorCommands.openIssue(target),
            },
          ]
        : []),
      ...(can.opId !== null
        ? [
            { label: 'Retry Change', run: () => errorCommands.retry(target) },
            {
              label: 'Discard Change',
              run: () => errorCommands.discard(target),
            },
          ]
        : []),
      ...(can.plugin
        ? [
            {
              label: 'Restart Plugin',
              run: () => errorCommands.restartPlugin(target),
            },
          ]
        : []),
      {
        label: 'Copy Details',
        accelerator: acceleratorFor('errors.copySelected'),
        run: () => errorCommands.copy(target),
      },
      { separator: true },
      {
        label: 'Delete Error',
        accelerator: acceleratorFor('errors.deleteSelected'),
        run: () => errorCommands.delete([target]),
      },
    ];
  };

  const rowMenu = (target: ErrorEntry, at?: { x: number; y: number }) => {
    // On one of several selected: the menu is for all of them.
    const many = picked.length > 1 && picked.includes(target) ? picked : null;
    if (many) {
      void openMenu(
        [
          { header: `${many.length} selected` },
          {
            label: `Delete ${many.length} Errors`,
            accelerator: acceleratorFor('errors.deleteSelected'),
            run: () => errorCommands.delete(many),
          },
        ],
        at,
      );
      return;
    }
    setSelection(new Set([idOf(target)]));
    selectError(idOf(target));
    // A short heading: the message is the panel's, and too long for a menu.
    const source = ERROR_SOURCE_LABELS[target.source];
    const header = target.key ? `${target.key} · ${source}` : source;
    void openMenu([{ header }, ...entriesFor(target)], at);
  };

  // The header's menu: what acts on all of them.
  const openErrorsMenu = () => void errorsMenu.show([entry('errors.clear')]);

  /** ↵ opens the issue, ⌘C copies the details; true when it took the key. */
  const rowKey = (event: KeyboardEvent, focusedIndex: number) => {
    const target = all[focusedIndex];
    if (!target) return false;
    const mod = event.metaKey || event.ctrlKey;
    if (event.key === 'Enter' && !mod && !event.altKey) {
      event.preventDefault();
      errorCommands.openIssue(target);
      return true;
    }
    if (
      mod &&
      !event.altKey &&
      !event.shiftKey &&
      event.key.toLowerCase() === 'c'
    ) {
      event.preventDefault();
      errorCommands.copy(target);
      return true;
    }
    return false;
  };

  return {
    errors,
    all,
    current,
    filter,
    setFilter,
    openId: cursor.current,
    selection,
    onSelectionChange,
    listRef,
    errorsMenu,
    openErrorsMenu,
    rowMenu,
    rowKey,
  };
}

export type ErrorsPage = ReturnType<typeof useErrorsPage>;
