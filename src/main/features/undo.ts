import type { WebContents } from 'electron';
import { TOAST_MS, type Toast } from '../../shared/undo';
import type { AppContext } from '../core/context';
import type { RecordUndo } from '../data/mutations';
import { UndoStack, type UndoEntry } from '../data/undo';
import { transaction } from '../db/database';

/** Steps kept; older ones fall off. */
const DEPTH = 50;

// Text fields keep their own undo: ⌘Z there edits the text, not the app.
const EDITING_TEXT = `(() => {
  const el = document.activeElement;
  if (!el) return false;
  if (el.isContentEditable) return true;
  if (el.tagName === 'TEXTAREA') return !el.readOnly && !el.disabled;
  if (el.tagName !== 'INPUT') return false;
  const types = ['text', 'search', 'url', 'tel', 'email', 'password', 'number'];
  return types.includes(el.type) && !el.readOnly && !el.disabled;
})()`;

// Then a view's own unsaved edits (a rule's draft: renderer useLocalUndo).
const localStep = (which: 'undo' | 'redo') =>
  `(() => typeof window.__localUndo === 'function' && window.__localUndo('${which}') === true)()`;

async function steppedLocally(contents: WebContents, which: 'undo' | 'redo') {
  try {
    return (await contents.executeJavaScript(localStep(which))) === true;
  } catch {
    return false;
  }
}

async function editingText(contents: WebContents) {
  try {
    return (await contents.executeJavaScript(EDITING_TEXT)) === true;
  } catch {
    return false;
  }
}

/**
 * The app's one undo stack. Undoable writes the user starts in the app go
 * through `record`; `app.undo` / `app.redo` revert and re-apply them, the
 * `app.undo` store tells menus and ⌘K what they would do, and `app.toast`
 * confirms each step. MCP writes never reach `record`.
 */
export function registerUndo(context: AppContext): {
  record: RecordUndo;
  /** The last step recorded so far (`app.undoSince { after }`). */
  mark: () => number;
} {
  const { commands, stores, db } = context;
  const stack = new UndoStack(DEPTH, context.errors);

  stores.define('app.undo', { canUndo: false, canRedo: false });
  stores.define('app.toast', null);

  const publish = () => {
    const undo = stack.peekUndo();
    const redo = stack.peekRedo();
    stores.set('app.undo', {
      canUndo: !!undo,
      canRedo: !!redo,
      undoLabel: undo?.label,
      redoLabel: redo?.label,
    });
  };

  let toastId = 0;
  const toast = (message: string, action?: Toast['action'], sticky?: true) => {
    const id = ++toastId;
    stores.set('app.toast', {
      id,
      message,
      action,
      ...(sticky ? { sticky } : {}),
    });
    if (sticky) return;
    setTimeout(() => {
      if (stores.get('app.toast')?.id === id) stores.set('app.toast', null);
    }, TOAST_MS);
  };
  commands.handle('app.toast', ({ message, action, sticky }) =>
    toast(message, action, sticky ? true : undefined),
  );
  commands.handle('app.dismissToast', () => stores.set('app.toast', null));
  const undoAction: Toast['action'] = { label: 'Undo', command: 'app.undo' };
  const redoAction: Toast['action'] = { label: 'Redo', command: 'app.redo' };

  /** Captures, applies and records in one transaction, so a failure leaves nothing behind. */
  const applyStep = (entry: Pick<UndoEntry, 'plan'>) =>
    transaction(db, () => {
      const revert = entry.plan.capture();
      entry.plan.apply();
      return revert;
    });

  const record: RecordUndo = (plan) => {
    let revert: UndoEntry['revert'];
    try {
      revert = applyStep({ plan });
    } catch (error) {
      // Never on the stack: what it kept for a redo goes now.
      plan.release?.();
      throw error;
    }
    stack.push(plan, revert, stores.get('app.page') ?? undefined);
    publish();
    toast(plan.done, undoAction);
  };

  /** Reverts the step on top, onto the redo side; undefined: none. */
  const revertTop = () => {
    const entry = stack.takeUndo();
    if (!entry) return undefined;
    try {
      transaction(db, entry.revert);
    } catch (error) {
      stack.pushRedone(entry);
      throw error;
    }
    stack.pushUndone(entry);
    publish();
    return entry;
  };

  // Several steps as one (a playbook run from a notification): those
  // recorded after `after`, only while `through` is still the newest, so
  // nothing done since is taken with them. Redo goes step by step.
  commands.handle('app.undoSince', ({ after, through, label }) => {
    if (stack.topSeq() !== through || through <= after) {
      toast('Other changes came after it: Undo takes them back one at a time.');
      return { undone: 0 };
    }
    let undone = 0;
    while (stack.topSeq() > after && revertTop()) undone++;
    toast(`Undone: ${label}`, redoAction);
    return { undone };
  });

  commands.handle('app.undo', async (params, { window }) => {
    if (!params?.app && window && (await editingText(window.webContents))) {
      window.webContents.undo();
      return;
    }
    if (window && (await steppedLocally(window.webContents, 'undo'))) return;
    const entry = revertTop();
    if (!entry) return;
    toast(`Undone: ${entry.plan.label}`, redoAction);
    // Back where the step was made, so the change is in view; then the
    // step's own follow-up (the item it brought back).
    if (entry.place) {
      await commands.run('nav.revisit', { page: entry.place }, window);
    }
    const after = entry.plan.afterUndo;
    if (after) await commands.run(after.id, after.params, window);
  });

  commands.handle('app.redo', async (params, { window }) => {
    if (!params?.app && window && (await editingText(window.webContents))) {
      window.webContents.redo();
      return;
    }
    if (window && (await steppedLocally(window.webContents, 'redo'))) return;
    const entry = stack.takeRedo();
    if (!entry) return;
    try {
      entry.revert = applyStep(entry);
    } catch (error) {
      stack.pushUndone(entry);
      throw error;
    }
    stack.pushRedone(entry);
    publish();
    toast(`Redone: ${entry.plan.label}`, undoAction);
    if (entry.place) {
      await commands.run('nav.revisit', { page: entry.place }, window);
    }
  });

  return { record, mark: () => stack.mark() };
}
