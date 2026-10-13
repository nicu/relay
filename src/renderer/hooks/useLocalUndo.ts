import { useEffect, useRef } from 'react';

type Step = (which: 'undo' | 'redo') => boolean;

declare global {
  interface Window {
    /**
     * Asked by main's `app.undo` / `app.redo` (features/undo.ts) before the
     * app's stack: true when a view stepped its own unsaved edits.
     */
    __localUndo?: Step;
  }
}

const steps: { current: Step }[] = [];

/**
 * Gives a view's unsaved edits (a rule's draft) first claim on ⌘Z / ⇧⌘Z,
 * after text fields and before the app's stack. `step` returns false when it
 * has nothing to step, and the app's stack goes on. The latest mounted wins.
 */
export function useLocalUndo(step: Step) {
  const latest = useRef(step);
  latest.current = step;
  useEffect(() => {
    const slot = latest;
    steps.push(slot);
    window.__localUndo = (which) => steps.at(-1)?.current(which) ?? false;
    return () => {
      steps.splice(steps.indexOf(slot), 1);
      if (steps.length === 0) delete window.__localUndo;
    };
  }, []);
}
