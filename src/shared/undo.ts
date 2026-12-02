// Undo / redo state shared by main (which owns the stack) and every window.
// See docs/commands.md › Undo.

import type { CommandCall, CommandParams, CommandId } from './commands';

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
    | { label: string; command: 'issues.changeStatus'; params: { key: string } }
    /** A move Jira turned down: log work and make it again. */
    | {
        label: string;
        command: 'issues.moveWithFields';
        params: {
          key: string;
          statusId: string;
          logWork: true;
          refusal?: string;
        };
      }
    /** An update was found (features/updates.ts): Download. */
    | { label: string; command: 'updates.download'; params: undefined }
    /** A branch started or merged: run the playbook offered for it. */
    | {
        label: string;
        command: 'playbooks.open';
        params: { id: string; key: string };
      }
    /** A capture kept (a video stopped in the browser): open it. */
    | { label: string; command: 'browser.openCapture'; params: { id: string } }
    /** Accepting would take a day past its working hours: log it anyway. */
    | {
        label: string;
        command: 'timesheet.acceptDrafts';
        params: CommandParams<'timesheet.acceptDrafts'>;
      }
    /** A notice's button (`notify.post`): any command, by id. */
    | { label: string; call: CommandCall };
}

/** How long a toast stays up. */
export const TOAST_MS = 5000;
