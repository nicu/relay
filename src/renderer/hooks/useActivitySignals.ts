import type { KeyboardEvent } from 'react';
import type { ActivitySignal, BucketNode } from '../../shared/activity';
import { useActivitySignal } from './useActivityCursor';
import { useIssueListKeys } from './useIssueListKeys';
import { usePaletteContext } from './usePaletteContext';

/** The issue a row of the tree is about: its own, or its group's. */
export const nodeIssue = (node: BucketNode | undefined) =>
  !node
    ? undefined
    : node.kind === 'issue'
      ? node.key || undefined
      : (node.issueKey ?? undefined);

/**
 * The Activity tree's selection and keys, as every issue list's
 * (`useIssueListKeys`): the selected signal (kept while the page is left),
 * its issue ⌘K's selection, the list keys (⌥S, ⌥A, Space, ⌘C, …) and the
 * row menu on the row's issue; Esc deselects.
 */
export function useActivitySignals(signals: readonly ActivitySignal[]) {
  const [selectedId, select] = useActivitySignal();
  const signal = signals.find((one) => one.id === selectedId) ?? null;
  const open = signal?.issueKey ?? null;
  const selection: ReadonlySet<string> = signal
    ? new Set([signal.id])
    : new Set();
  const keys = useIssueListKeys({
    selection: open ? new Set([open]) : new Set(),
    // Esc, or a click on the empty space: nothing selected.
    onSelectionChange: (next) => {
      if (next.size === 0) select(null);
    },
    open,
  });
  usePaletteContext(
    open ? { kinds: ['issue'], count: 1, key: open, issueKeys: [open] } : null,
  );
  return {
    selection,
    onSelectionChange: (next: ReadonlySet<string>) =>
      select([...next][0] ?? null),
    onKeyDown: (event: KeyboardEvent, node: BucketNode | undefined) =>
      keys.onKeyDown(event, nodeIssue(node)),
    onItemContextMenu: (node: BucketNode, at?: { x: number; y: number }) => {
      const key = nodeIssue(node);
      if (key) keys.onIssueMenu(key, at);
    },
  };
}
