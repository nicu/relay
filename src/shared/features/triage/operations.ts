// Triage's suggestions (docs/plans/triage-suggestions.md): each command
// takes explicit targets and runs the real verb with the suggested value;
// dismissing is a local write of its own (undoable).

import { z } from 'zod';
import { windowOnly } from '../../access';
import { checkedBy, command, mutation, typed } from '../../operations';
import { topics } from '../../data/topics';
import { isTriageKind } from '../../triage/suggest';
import type { TriageAccepted } from '../../commands';

const key = z.string();
const keys = z.array(key);
/** A kind of suggestion; main refuses any other (`isTriageKind`). */
const kind = checkedBy(isTriageKind, 'a kind of suggestion');
/** The row, or the selection (`keys`). */
const rowOrSelection = z.object({ key, keys: keys.optional() });

export const TRIAGE_COMMANDS = {
  // Offered while a project's page shows (its handler mounts there).
  /**
   * Accepts one of an issue's triage suggestions
   * (docs/plans/triage-suggestions.md): runs the real verb with its value
   * (the epic change, the assignment, a Duplicate link), so the outbox,
   * offline and undo are theirs. `value` makes sure it's still the one
   * suggested; without it, whatever is suggested now.
   */
  'triage.accept': command({
    host: 'main',
    title: 'Accept suggestion',
    input: z.object({ key, kind, value: z.string().optional() }),
    output: typed<TriageAccepted>(),
  }),
  /**
   * Accepts every Epic and Assignee suggestion of these issues, else of
   * every issue on Triage's list (⇧⌥Y), one undo step (Same words stays the
   * user's).
   */
  'triage.acceptAll': command({
    keys: 'Alt+Shift+Y',
    host: 'main',
    title: 'Accept all suggestions',
    palette: {
      section: 'view',
      title: 'Accept all suggestions on Triage',
      keywords: 'triage suggested epic assignee',
    },
    input: z.object({ keys }).optional(),
    output: typed<TriageAccepted>(),
  }),
  /** Dismisses a suggestion: that value never returns for that issue; undoable. */
  'triage.dismiss': command({
    host: 'main',
    title: 'Dismiss suggestion',
    input: z.object({ key, kind, value: z.string().optional() }),
  }),
  /**
   * Accepts an issue's suggested epic (⇧⌥E on a Triage row), or each of
   * the selection's (`keys`), one undo step.
   */
  'triage.acceptEpic': command({
    // The Calendar layout's, while it's offered (CALENDAR_LAYOUT_SHOWN): ⌥⌘C,
    // and ⌥← ⌥→ on the issue under its cursor.
    // Triage's view keys (TRIAGE_KEYS): a row's suggestions, or the
    // selection's; ⇧⌥Y every row's.
    keys: 'Alt+Shift+E',
    host: 'main',
    title: 'Accept suggested epic',
    palette: {
      appliesTo: 'issue',
      title: 'Accept suggested epic of {key}',
      keywords: 'triage suggestion',
    },
    input: rowOrSelection,
    output: typed<TriageAccepted>(),
  }),
  /**
   * Accepts an issue's suggested assignee (⇧⌥O on a Triage row), or each
   * of the selection's (`keys`), one undo step.
   */
  'triage.acceptAssignee': command({
    keys: 'Alt+Shift+O',
    host: 'main',
    title: 'Accept suggested assignee',
    palette: {
      appliesTo: 'issue',
      title: 'Accept suggested assignee of {key}',
      keywords: 'triage suggestion owner',
    },
    input: rowOrSelection,
    output: typed<TriageAccepted>(),
  }),
  /**
   * Accepts the Epic and Assignee suggestions of the row, or of the
   * selection (`keys`), one undo step (⌥Y).
   */
  'triage.acceptSuggestions': command({
    keys: 'Alt+Y',
    host: 'main',
    title: 'Accept suggestions',
    palette: {
      appliesTo: 'issue',
      many: true,
      title: 'Accept suggestions for {key}',
      keywords: 'triage suggested epic assignee',
    },
    input: rowOrSelection,
    output: typed<TriageAccepted>(),
  }),
  /**
   * Dismisses the row's Epic and Assignee suggestions (⇧⌥D), or the
   * selection's (`keys`), one undo step.
   */
  'triage.dismissSuggestions': command({
    keys: 'Alt+Shift+D',
    host: 'main',
    title: 'Dismiss suggestions',
    palette: {
      appliesTo: 'issue',
      title: 'Dismiss suggestions for {key}',
      keywords: 'triage suggested',
    },
    input: rowOrSelection,
  }),
};

// Triage's suggestions (local only, undoable; docs/plans/triage-suggestions.md)
export const TRIAGE_MUTATIONS = {
  /** Dismisses a suggestion: that value never returns for that issue. */
  triageDismiss: mutation({
    access: windowOnly('local', 'window'),
    input: z.object({
      key,
      kind,
      value: z.string(),
      /** What it read as ("Refunds v2"), for the toast and Settings. */
      label: z.string().optional(),
    }),
    touches: [topics.triage(), topics.list('triage')],
  }),
};
