import { useEffect, useMemo, useState, type KeyboardEvent } from 'react';
import type { Capture } from '../../shared/captures';
import { useCaptures } from '../data/useCaptures';
import { useMutation } from '../data/useMutation';
import {
  CAPTURE_KINDS,
  captureSubject,
  capturesOfKind,
  type CapturesFilter,
} from '../view-models/capturesPage';
import { selectCapture, useCapturesCursor } from './useCapturesCursor';
import { runCommand, useCommandHandler } from './useCommands';
import { useContextMenu, type MenuEntry } from './useContextMenu';
import { useListPageCursor } from './useListPageCursor';
import { usePaletteContext } from './usePaletteContext';
import { usePersistentState } from './usePersistentState';
import { usePlatform } from './usePlatform';

const idOf = (capture: Capture) => capture.id;

/** What each action on a capture runs: always a command, by name. */
export const captureCommands = {
  open: (capture: Capture) =>
    void runCommand('browser.openCapture', { id: capture.id }),
  reveal: (capture: Capture) =>
    void runCommand('browser.revealCapture', { id: capture.id }),
  copy: (capture: Capture) => {
    if (capture.kind === 'screenshot')
      void runCommand('browser.copyCapture', { id: capture.id });
  },
};

/**
 * The Captures page's state and handlers (docs/plans/browser-bridge.md ›
 * Captures), as the Errors page's: the list by kind, the cursor shown in
 * the panel, the selection (⇧ or ⌘ click, ⇧↑↓, ⌘A) and its commands (⌘K ›
 * the capture), the row menu. Deleting is an undo step.
 */
export function useCapturesPage() {
  const { acceleratorFor } = usePlatform();
  const [filter, setFilter] = usePersistentState<CapturesFilter>(
    'relay.captures.filter',
    'all',
  );
  const captures = useCaptures();
  const cursor = useCapturesCursor();
  const openMenu = useContextMenu();
  const remove = useMutation('captureDelete');

  const all = useMemo(
    () => capturesOfKind(captures.data ?? [], filter),
    [captures.data, filter],
  );
  const current = all.find((c) => idOf(c) === cursor.current) ?? null;

  // The selection, kept with the cursor as an issue list's: the open capture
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
    if (!keep) selectCapture([...next][next.size - 1]);
  };
  /** The selected captures still listed, else the open one. */
  const picked = useMemo(() => {
    const listed = all.filter((c) => selection.has(idOf(c)));
    return listed.length > 0 ? listed : current ? [current] : [];
  }, [all, selection, current]);

  const { listRef } = useListPageCursor({
    all,
    shown: all,
    idOf,
    rowIndex: (id) => all.findIndex((c) => idOf(c) === id),
    current: cursor.current,
    status: captures.status,
    select: selectCapture,
  });

  const deleteCaptures = (targets: readonly Capture[]) => {
    if (targets.length > 0) void remove.run({ ids: targets.map((c) => c.id) });
  };

  usePaletteContext(
    current
      ? {
          kinds: ['capture'],
          count: picked.length,
          title:
            picked.length > 1
              ? `${picked.length} captures`
              : `${CAPTURE_KINDS[current.kind]} · ${captureSubject(current)}`,
          issueKeys: [],
        }
      : null,
  );

  const on = (run: (c: Capture) => void) => () => {
    if (current) run(current);
  };
  useCommandHandler(
    'captures.openSelected',
    on(captureCommands.open),
    !!current,
  );
  useCommandHandler(
    'captures.revealSelected',
    on(captureCommands.reveal),
    !!current,
  );
  useCommandHandler(
    'captures.copySelected',
    on(captureCommands.copy),
    current?.kind === 'screenshot',
  );
  useCommandHandler(
    'captures.deleteSelected',
    () => deleteCaptures(picked),
    picked.length > 0,
  );

  /** What can be done with a capture, as menu entries. */
  const entriesFor = (target: Capture): MenuEntry[] => [
    { label: 'Open', run: () => captureCommands.open(target) },
    { label: 'Show in Finder', run: () => captureCommands.reveal(target) },
    ...(target.kind === 'screenshot'
      ? [{ label: 'Copy Screenshot', run: () => captureCommands.copy(target) }]
      : []),
    { separator: true },
    {
      label: 'Delete Capture',
      accelerator: acceleratorFor('captures.deleteSelected'),
      run: () => deleteCaptures([target]),
    },
  ];

  const rowMenu = (target: Capture, at?: { x: number; y: number }) => {
    // On one of several selected: the menu is for all of them.
    const many = picked.length > 1 && picked.includes(target) ? picked : null;
    if (many) {
      void openMenu(
        [
          { header: `${many.length} selected` },
          {
            label: `Delete ${many.length} Captures`,
            accelerator: acceleratorFor('captures.deleteSelected'),
            run: () => deleteCaptures(many),
          },
        ],
        at,
      );
      return;
    }
    setSelection(new Set([idOf(target)]));
    selectCapture(idOf(target));
    void openMenu(
      [{ header: CAPTURE_KINDS[target.kind] }, ...entriesFor(target)],
      at,
    );
  };

  /** ↵ opens the capture, ⌘C copies a screenshot; true when it took the key. */
  const rowKey = (event: KeyboardEvent, focusedIndex: number) => {
    const target = all[focusedIndex];
    if (!target) return false;
    const mod = event.metaKey || event.ctrlKey;
    if (event.key === 'Enter' && !mod && !event.altKey) {
      event.preventDefault();
      captureCommands.open(target);
      return true;
    }
    if (
      mod &&
      !event.altKey &&
      !event.shiftKey &&
      event.key.toLowerCase() === 'c' &&
      target.kind === 'screenshot'
    ) {
      event.preventDefault();
      captureCommands.copy(target);
      return true;
    }
    return false;
  };

  return {
    captures,
    all,
    total: captures.data?.length ?? 0,
    current,
    filter,
    setFilter,
    selection,
    onSelectionChange,
    listRef,
    rowMenu,
    rowKey,
    deleteCaptures,
  };
}

export type CapturesPage = ReturnType<typeof useCapturesPage>;
