// How a write becomes undoable, and the stack that holds them. Electron-free:
// the `undo` feature (src/main/features/undo.ts) owns the one stack and turns
// it into the `app.undo` store, the commands and the toast.
// See docs/data-layer.md › Undo.

import type { CommandCall } from '../../shared/commands';
import { errorMessage } from '../../shared/errors';
import { errorRefs, type ErrorRecorder } from '../errors/log';

/** Puts back what a write changed. */
export type Revert = () => void;

/**
 * What an undoable mutation hands the undo stack instead of running itself.
 * Built from the params before anything is written, so it can resolve them to
 * a concrete form (`every listed item` → the ids it meant) and redo the same.
 */
export interface UndoPlan {
  /** Imperative, for menus and ⌘K: `Mark ONE-12 as done`. */
  label: string;
  /** Past tense, for the toast: `Marked ONE-12 as done`. */
  done: string;
  /**
   * Records what `apply` is about to change and returns how to put it back.
   * Runs in the same transaction as `apply`, before it, every time (the first
   * run and each redo).
   *
   * Local-only state: snapshot the affected rows; the revert restores them.
   * Jira writes (through the outbox): use `revertOutboxWrite`, which cancels
   * the queued entry while it is still unpushed, else queues the inverse.
   */
  capture(): Revert;
  /** The write itself; runs again on redo. */
  apply(): void;
  /** Run in the triggering window after an undo (the item came back: open it). */
  afterUndo?: CommandCall;
  /**
   * The step left the stack for good (fell off the bottom, its redo was
   * cleared by a new step, or it never got on): free what it kept for a
   * redo (an attachment's bytes on disk).
   */
  release?(): void;
}

/**
 * Several plans as one step (a change made to a selection): each captures,
 * then each applies, and undo puts them back newest first. One plan stays
 * itself, its own label and all.
 */
export function combinePlans(
  plans: readonly UndoPlan[],
  step: Pick<UndoPlan, 'label' | 'done'>,
): UndoPlan {
  if (plans.length === 1) return plans[0];
  return {
    ...step,
    capture: () => {
      const reverts = plans.map((plan) => plan.capture());
      return () => [...reverts].reverse().forEach((revert) => revert());
    },
    apply: () => plans.forEach((plan) => plan.apply()),
    release: () => plans.forEach((plan) => plan.release?.()),
  };
}

/** What a Jira write needs for undo once the outbox exists (data-layer.md › Outbox). */
export interface OutboxWriteUndo {
  /** Drops this write's outbox entry if it hasn't been pushed; true if it did. */
  cancelPending(): boolean;
  /** Queues the compensating write (the old value back) through the outbox. */
  queueInverse(): void;
}

/**
 * The revert for a write that reaches Jira: restore the local rows, then
 * either cancel the unpushed outbox entry (Jira never saw it) or queue the
 * inverse so Jira follows. Use it as the return value of `UndoPlan.capture`.
 */
export function revertOutboxWrite(
  restoreLocal: Revert,
  outbox: OutboxWriteUndo,
): Revert {
  return () => {
    restoreLocal();
    if (!outbox.cancelPending()) outbox.queueInverse();
  };
}

/** A recorded step: the plan and its current revert. */
export interface UndoEntry {
  plan: UndoPlan;
  revert: Revert;
  /** The page the step was made on; undo and redo go back to it. */
  place?: string;
  /** Its place in the order steps were recorded (`mark`, `app.undoSince`). */
  seq: number;
}

/** Undone and redoable steps, newest last. In memory only: a restart forgets them. */
export class UndoStack {
  private done: UndoEntry[] = [];
  private undone: UndoEntry[] = [];
  private recorded = 0;

  constructor(
    private readonly depth = 50,
    /** Where a step whose release failed is recorded. */
    private readonly errors?: Pick<ErrorRecorder, 'record'>,
  ) {}

  /** Frees what a step kept; a failure there never stops the stack. */
  private release = (entry: UndoEntry | undefined) => {
    try {
      entry?.plan.release?.();
    } catch (error) {
      this.errors?.record({
        source: 'data',
        command: 'undo',
        message: `Releasing the undo step “${entry?.plan.label}” failed: ${errorMessage(error)}`,
        ref: errorRefs.undo,
      });
    }
  };

  /** Records a step that has just been applied; clears the redo side. */
  push(plan: UndoPlan, revert: Revert, place?: string) {
    this.done.push({ plan, revert, place, seq: ++this.recorded });
    if (this.done.length > this.depth) this.release(this.done.shift());
    this.undone.splice(0).forEach(this.release);
  }

  /** The step Undo would revert, taken off the stack. */
  takeUndo() {
    return this.done.pop();
  }

  /** The step Redo would apply, taken off the redo side. */
  takeRedo() {
    return this.undone.pop();
  }

  /** Puts an undone step on the redo side. */
  pushUndone(entry: UndoEntry) {
    this.undone.push(entry);
  }

  /** Puts a redone step back without clearing the redo side. */
  pushRedone(entry: UndoEntry) {
    this.done.push(entry);
  }

  peekUndo() {
    return this.done.at(-1)?.plan;
  }

  /** The last step recorded so far: steps recorded after it number above it. */
  mark() {
    return this.recorded;
  }

  /** The number of the step Undo would revert; 0: none. */
  topSeq() {
    return this.done.at(-1)?.seq ?? 0;
  }

  peekRedo() {
    return this.undone.at(-1)?.plan;
  }

  clear() {
    [...this.done.splice(0), ...this.undone.splice(0)].forEach(this.release);
  }
}
