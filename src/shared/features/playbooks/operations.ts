// Playbooks (docs/plans/playbooks.md › Playbooks): what one would do on an
// issue, and running it, each step as the app's own command.

import { z } from 'zod';
import { windowOnly } from '../../access';
import { command, mutation, noInput, oneOf, typed } from '../../operations';
import { topics } from '../../data/topics';
import type { IssueStatus, MoveOutcome } from '../../data/models';
import type { Action } from '../../actions';
import type { PlannedStep, Playbook, PlaybookTrigger } from '../../playbooks';
import type { PlaybooksImportPreview } from '../../playbooks-file';

/** Checked by the handler (`playbookProblem`, a name trimmed), as before. */
const playbook = typed<Playbook>();
const ids = z.array(z.string());
const TRIGGERS: Record<PlaybookTrigger, true> = { branch: true, merge: true };

export const PLAYBOOK_COMMANDS = {
  /**
   * What running a playbook on an issue would do: its steps (nested ones
   * flattened in), each to run or skipped with why, and for each move its
   * status found by name, else the statuses to pick from.
   */
  'playbooks.plan': command({
    effect: 'read',
    host: 'main',
    title: 'Plan playbook',
    input: z.object({ id: z.string(), key: z.string() }),
    output: typed<{
      key: string;
      projectKey: string;
      steps: PlannedStep[];
      moves: Record<string, { statusId?: string; choices: IssueStatus[] }>;
    }>(),
  }),
  /**
   * Runs a playbook on issues, each step as the app's own command: `skip`
   * the optional steps unticked, `statuses` a move step's picked status by
   * step id (`remember`: kept for the issue's project).
   */
  'playbooks.run': command({
    // A playbook's steps change Jira.
    effect: 'jira',
    host: 'main',
    title: 'Run playbook',
    input: z.object({
      id: z.string(),
      keys: z.array(z.string()),
      skip: z.array(z.string()).optional(),
      statuses: z.record(z.string(), z.string()).optional(),
      remember: z.boolean().optional(),
    }),
    output: typed<{
      runs: {
        key: string;
        steps: {
          id: string;
          label: string;
          state: 'done' | 'skipped' | 'failed';
          reason?: string;
        }[];
      }[];
    }>(),
  }),
  /** Opens a playbook's run dialog on the issue asked for, else the one shown. */
  'playbooks.open': command({
    host: 'window',
    title: 'Run playbook…',
    input: z.object({ id: z.string(), key: z.string().optional() }),
  }),
  /** Main: saves these playbooks (all when no ids) to a file the user picks. */
  'playbooks.export': command({
    host: 'main',
    title: 'Export playbooks…',
    palette: { section: 'playbooks', keywords: 'save file json' },
    input: z.object({ ids: ids.optional() }).optional(),
  }),
  /** Main: asks for a playbooks file and returns its playbooks, each marked against the current list. */
  'playbooks.readImport': command({
    host: 'main',
    title: 'Read playbooks file',
    input: noInput,
    output: typed<PlaybooksImportPreview | null>(),
  }),
  /**
   * Main: the playbook a trigger offers (docs/plans/playbooks.md ›
   * Triggers): a new branch or a merge, `id` null for none. One playbook
   * per trigger; it replaces the one before.
   */
  'playbooks.setTrigger': command({
    host: 'main',
    title: 'Set playbook trigger',
    input: z.object({ trigger: oneOf(TRIGGERS), id: z.string().nullable() }),
  }),
  /** Window: the open playbook offered on a new branch, or not. */
  'playbooks.toggleBranchTrigger': command({
    host: 'window',
    title: 'Offer on a new branch',
    palette: {
      appliesTo: 'playbook',
      single: true,
      keywords: 'trigger git branch start',
    },
    input: noInput,
  }),
  /** Window: the open playbook offered on a merge, or not. */
  'playbooks.toggleMergeTrigger': command({
    host: 'window',
    title: 'Offer on a merge',
    palette: {
      appliesTo: 'playbook',
      single: true,
      keywords: 'trigger git branch merged review',
    },
    input: noInput,
  }),
  /** A menu of the playbooks, to run one on the issue asked for or shown. */
  'playbooks.pick': command({
    host: 'window',
    title: 'Run a playbook…',
    palette: {
      appliesTo: 'issue',
      single: true,
      title: 'Run a playbook on {key}…',
    },
    input: z.object({ key: z.string() }).optional(),
  }),
  /**
   * Runs one action (shared/actions: a move, a comment, a field, a timer, a
   * skill, a playbook…) through the one executor, as the user's own change:
   * read against the issue first, a value it doesn't allow refused naming
   * those it allows. A move goes as `issues.move` does (`asks`: its dialog's).
   */
  'actions.run': command({
    host: 'main',
    title: 'Run an action',
    // Checked by the handler (`actionProblem`), whose refusal says what's
    // wrong and what it allows, as before.
    input: z.object({ action: typed<Action>() }),
    output: typed<MoveOutcome | { state: 'done' }>(),
  }),
};

// Playbooks (local only, undoable; docs/plans/playbooks.md › Playbooks).
export const PLAYBOOK_MUTATIONS = {
  /** Adds a playbook, or replaces the one with its id (checked: none may run itself). */
  playbookSave: mutation({
    access: windowOnly('setup', 'library'),
    input: z.object({ playbook }),
    touches: [topics.playbooks()],
  }),
  playbookDelete: mutation({
    access: windowOnly('setup', 'library'),
    input: z.object({ id: z.string() }),
    touches: [topics.playbooks()],
  }),
  /** Puts the playbooks in this order (their ids). */
  playbookReorder: mutation({
    access: windowOnly('setup', 'library'),
    input: z.object({ ids }),
    touches: [topics.playbooks()],
  }),
  /** Adds the chosen playbooks of a file (`ids`; none: all), each replacing the one with its id. */
  playbooksImport: mutation({
    access: windowOnly('setup', 'library'),
    input: z.object({ playbooks: z.array(playbook), ids: ids.optional() }),
    touches: [topics.playbooks()],
  }),
};
