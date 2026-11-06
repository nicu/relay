import type { WebContents } from 'electron';
import { TOAST_MS, type Toast } from '../../shared/undo';
import type { AppContext } from '../core/context';
import type { RecordUndo } from '../data/mutations';
import { UndoStack, type UndoEntry } from '../data/undo';
import { transaction } from '../db/database';
import type { SyncEngine } from '../sync/engine';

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
export function registerUndo(
  context: AppContext,
  sync: SyncEngine,
): { record: RecordUndo } {
  const { commands, stores, db } = context;
  const stack = new UndoStack(DEPTH);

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
  const toast = (
    message: string,
    action?: Toast['action'],
    sticky?: true,
    progress?: Toast['progress'],
  ) => {
    const id = ++toastId;
    stores.set('app.toast', {
      id,
      message,
      action,
      ...(sticky ? { sticky } : {}),
      ...(progress ? { progress } : {}),
    });
    if (sticky) return;
    setTimeout(() => {
      if (stores.get('app.toast')?.id === id) stores.set('app.toast', null);
    }, TOAST_MS);
  };
  commands.handle('app.toast', ({ message, action, sticky, progress }) =>
    toast(message, action, sticky ? true : undefined, progress),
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

  const record: RecordUndo = (plan, topics) => {
    let revert: UndoEntry['revert'];
    try {
      revert = applyStep({ plan });
    } catch (error) {
      // Never on the stack: what it kept for a redo goes now.
      plan.release?.();
      throw error;
    }
    stack.push(plan, topics, revert, stores.get('app.page') ?? undefined);
    publish();
    toast(plan.done, undoAction);
  };

  commands.handle('app.undo', async (params, { window }) => {
    if (!params?.app && window && (await editingText(window.webContents))) {
      window.webContents.undo();
      return;
    }
    if (window && (await steppedLocally(window.webContents, 'undo'))) return;
    const entry = stack.takeUndo();
    if (!entry) return;
    try {
      transaction(db, entry.revert);
    } catch (error) {
      stack.pushRedone(entry);
      throw error;
    }
    stack.pushUndone(entry);
    sync.changed(entry.topics);
    publish();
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
    sync.changed(entry.topics);
    publish();
    toast(`Redone: ${entry.plan.label}`, undoAction);
    if (entry.place) {
      await commands.run('nav.revisit', { page: entry.place }, window);
    }
  });

  return { record };
}
