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
  /** Stays until closed (`app.dismissToast`) or replaced: a reason to read. */
  sticky?: boolean;
  /** Undo / Redo, or what to do about it (a refused move: Change status…). */
  action?:
    | { label: string; command: Extract<CommandId, 'app.undo' | 'app.redo'> }
    | { label: string; command: 'issue.changeStatus'; params: { key: string } }
    /** A move Jira turned down: log work and make it again. */
    | {
        label: string;
        command: 'issue.moveWithFields';
        params: { key: string; statusId: string; logWork: true };
      }
    /** An update was found (features/updates.ts): Download. */
    | { label: string; command: 'updates.download'; params: undefined }
    /** A plugin's toast (docs/plugins.md › Toasts): one of its own commands. */
    | {
        label: string;
        command: 'plugins.run';
        params: { command: string; params?: Record<string, unknown> };
      };
  /**
   * How far a plugin's long command has got (`relay.progress`): `done` of
   * `total` draws a bar, neither a spinner. Sticky while it runs.
   */
  progress?: { done?: number; total?: number };
}

/** How long a toast stays up. */
export const TOAST_MS = 5000;
