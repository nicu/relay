import { useEffect, useState } from 'react';
import { useIssueCursor } from './useIssueCursor';

/**
 * An issue list's selection, kept in step with the issue cursor: the open
 * issue (the right panel's) is the selected one; it survives leaving the page
 * and coming back, and `issue.open` can set it. `open` is that issue.
 * `local`: a list inside another view (an issue's Overlapping work) selects
 * on its own, leaving the cursor, and so the page's open issue, alone.
 */
export function useIssueSelection(viewId: string, local = false) {
  const [cursor, setCursor] = useIssueCursor();
  const [selection, setSelection] = useState<ReadonlySet<string>>(() =>
    !local && cursor.view === viewId && cursor.key
      ? new Set([cursor.key])
      : new Set(),
  );
  useEffect(() => {
    if (local || cursor.view !== viewId || !cursor.key) return;
    if (!selection.has(cursor.key)) setSelection(new Set([cursor.key]));
  }, [cursor]);
  const onSelectionChange = (next: ReadonlySet<string>) => {
    setSelection(next);
    if (local) return;
    const current = cursor.view === viewId ? cursor.key : null;
    // Several selected: keep the open one if it's still among them.
    const key =
      next.size === 0
        ? null
        : current && next.has(current)
          ? current
          : [...next][next.size - 1];
    setCursor({ view: viewId, key });
  };
  const open = local
    ? ([...selection].pop() ?? null)
    : cursor.view === viewId
      ? cursor.key
      : null;
  return { selection, onSelectionChange, open };
}
