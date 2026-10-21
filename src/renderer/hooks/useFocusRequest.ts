import { useEffect, useRef } from 'react';

/** The last request each editor served, across remounts. */
const served = new Map<string, number>();

/**
 * An editor's name field takes focus (its text selected) once per request:
 * the cursor store bumps `request` (↵ in the list, a new rule or recipe),
 * and opening another item doesn't serve it again. `editor` names whose.
 */
export function useFocusRequest(editor: string, request: number) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (request <= (served.get(editor) ?? 0)) return;
    served.set(editor, request);
    ref.current?.focus();
    ref.current?.select();
  }, [editor, request]);
  return ref;
}
