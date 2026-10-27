// Undo / redo state shared by main (which owns the stack) and every window.
// See docs/commands.md › Undo.

import type { CommandId } from './commands';

/** What Undo and Redo would do now. Labels are imperative (`Mark ONE-12 as done`). */
export interface UndoState {
  canUndo: boolean;
  canRedo: boolean;
  undoLabel?: string;
  redoLabel?: string;
}

/** A short message at the bottom of the window, with at most one action. */
export interface Toast {
  /** Changes with every toast, so a repeat of the same text restarts it. */
  id: number;
  message: string;
  /** Undo / Redo, or what to do about it (a refused move: Change status…). */
  action?:
    | { label: string; command: Extract<CommandId, 'app.undo' | 'app.redo'> }
    | { label: string; command: 'issue.changeStatus'; params: { key: string } }
    /** An update was found (features/updates.ts): Download. */
    | { label: string; command: 'updates.download'; params: undefined };
}

/** How long a toast stays up. */
export const TOAST_MS = 5000;
