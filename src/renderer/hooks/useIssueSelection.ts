import { useEffect, useEffectEvent, useState } from 'react';
import { useIssueCursor } from './useIssueCursor';

/**
 * An issue list's selection, kept in step with the issue cursor: the open
 * issue (the right panel's) is the selected one; it survives leaving the page
 * and coming back, and `issues.open` can set it. `open` is that issue.
 */
export function useIssueSelection(viewId: string) {
  const [cursor, setCursor] = useIssueCursor();
  const [selection, setSelection] = useState<ReadonlySet<string>>(() =>
    cursor.view === viewId && cursor.key ? new Set([cursor.key]) : new Set(),
  );
  const follow = useEffectEvent(() => {
    if (cursor.view !== viewId || !cursor.key) return;
    if (!selection.has(cursor.key)) setSelection(new Set([cursor.key]));
  });
  // As the cursor moves, not as the selection changes under it.
  useEffect(() => follow(), [cursor]);
  const onSelectionChange = (next: ReadonlySet<string>) => {
    setSelection(next);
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
  const open = cursor.view === viewId ? cursor.key : null;
  return { selection, onSelectionChange, open };
}
