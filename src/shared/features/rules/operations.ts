// Rules (docs/rules.md): the engine's dry run, the rule tools (draft, check)
// and the list's edits. Rules are local data: no outbox. A rule is taken as
// given and normalised where it's read or stored (`normalizeRule`), so the
// door lets through whatever that would turn into one.

import { z } from 'zod';
import { windowOnly } from '../../access';
import { command, mutation, noInput, query, typed } from '../../operations';
import { topics } from '../../data/topics';
import type { Page } from '../../data/params';
import type { PendingRuleAsk, RulesData } from '../../data/rules';
import type { InboxEvent } from '../../data/inbox';
import type { MoveOutcome } from '../../data/models';
import type { RulesImportPreview } from '../../commands';
import type { Rule } from '../../rules/model';
import type { RuleRunEntry, RunResult } from '../../rules/run';
import type {
  RuleCheck,
  RuleDraftResult,
  RuleSpec,
  SaveImpact,
  StatusMatch,
} from '../../rules/check';

/** Normalised by the handler or the store (`normalizeRule`), as before. */
const rule = typed<Rule>();
const ids = z.array(z.string());
/** `apply`: also re-decide the stored changes, in the same undo step. */
const apply = z.boolean().optional();
/** A status as a rule names it (`StatusRef`). */
const status = z.object({
  id: z.string(),
  name: z.string(),
  /** Where the picker found it; informational. */
  projectKey: z.string().optional(),
});

export const RULE_COMMANDS = {
  /**
   * A dry run of every kind of rule over the stored data: the given rules
   * (default: every enabled one) over the given issues (default: every
   * involved issue). Nothing is stored (MCP `preview_rules`).
   */
  'rules.run': command({
    effect: 'read',
    host: 'main',
    title: 'Dry run rules',
    input: z
      .object({
        ruleIds: z.array(z.string()).optional(),
        issueKeys: z.array(z.string()).optional(),
      })
      .optional(),
    output: typed<RunResult>(),
  }),
  /**
   * Main: a draft's heads-up among the other rules (docs/rules.md ›
   * Heads-up), its examples and what saving it would move in Inbox.
   * `replaces`: the saved rule it edits (else the one with its id, if any;
   * a new rule goes first). Nothing changes.
   */
  'rules.check': command({
    effect: 'read',
    host: 'main',
    title: 'Check rule',
    input: z.object({ rule, replaces: z.string().optional() }),
    output: typed<RuleCheck>(),
  }),
  /** Main: a rule built from an agent's description. */
  'rules.draft': command({
    effect: 'read',
    host: 'main',
    title: 'Draft rule',
    // Built by the factory (`ruleFromSpec`), which says why one can't be a rule.
    input: z.object({ spec: typed<RuleSpec>() }),
    output: typed<RuleDraftResult>(),
  }),
  /**
   * Does what a rule's Jira action waiting in the review asked
   * (`transition`, `comment`, `set_field`, `add_to_release`), and resolves
   * it. `asks`: the move wants more; nothing happened.
   */
  'rules.approveAsk': command({
    host: 'main',
    title: 'Approve the rule’s change',
    input: z.object({ id: z.string() }),
    output: typed<MoveOutcome | { state: 'done' }>(),
  }),
  /** Dismisses a rule's Jira action waiting in the review: nothing is written. */
  'rules.dismissAsk': command({
    host: 'main',
    title: 'Dismiss the rule’s change',
    input: z.object({ id: z.string() }),
  }),
  /**
   * "Hide changes like this": a rule pre-filled from one of an item's events
   * (its latest when `eventId` is absent; the open item when no params), in a
   * modal (docs/rules.md › Rule from an event). `event` passes one the item
   * doesn't hold (an older change, from Activity).
   */
  'rules.fromEvent': command({
    host: 'window',
    title: 'Hide changes like this…',
    palette: { appliesTo: 'inboxItem', single: true },
    input: z
      .object({
        itemId: z.string(),
        eventId: z.string().optional(),
        // Pre-fills the rule as given, as before.
        event: typed<InboxEvent>().optional(),
      })
      .optional(),
  }),
  // Rules (main): the engine and files.
  /** Saves rules to a JSON file the user picks (all rules when `ids` is absent). */
  'rules.export': command({
    host: 'main',
    title: 'Export all rules…',
    palette: { section: 'rules' },
    input: z.object({ ids: ids.optional() }).optional(),
  }),
  /** Asks for a rules file and returns its rules, each marked against the current list. */
  'rules.readImport': command({
    host: 'main',
    title: 'Read rules file',
    input: noInput,
    output: typed<RulesImportPreview | null>(),
  }),
  // Rules (window): the Rules page.
  /**
   * Re-check Inbox: asks what re-deciding the stored changes of the last 30
   * days with the saved rules would move, then applies them (undoable).
   * Rule changes otherwise apply only to events from then on.
   */
  'rules.resort': command({
    host: 'window',
    title: 'Re-check Inbox',
    palette: {
      section: 'rules',
      keywords: 'apply rules existing events resort',
    },
    input: noInput,
  }),
  /**
   * Main: rules run after each sync, or only on schedule and on demand
   * (preference `rulesRunAfterSync`; the Rules page's menu).
   */
  'rules.toggleRunAfterSync': command({
    host: 'main',
    title: 'Run rules after sync',
    palette: {
      section: 'rules',
      keywords: 'sync schedule automatic on off',
    },
    input: noInput,
  }),
  /**
   * Window: the Testing instructions condition's field and template
   * (preferences `testField`, `testTemplate`) in a dialog; the condition's
   * own value in a rule opens the same.
   */
  'rules.editTestingInstructions': command({
    host: 'window',
    title: 'Testing instructions field…',
    palette: {
      section: 'rules',
      keywords: 'test template custom field condition',
    },
    input: noInput,
  }),
  /**
   * Main: what deciding the stored changes of the last 30 days with `rules`
   * (the whole list as it would be; absent: as saved) would move in Inbox.
   */
  'rules.saveImpact': command({
    host: 'main',
    title: 'What saving changes',
    // Each normalised by the handler (`normalizeRule`), one that isn't a
    // rule dropped; not a list: as saved. As before.
    input: z.object({ rules: typed<Rule[]>().optional() }).optional(),
    output: typed<SaveImpact>(),
  }),
  /** Main: the stored statuses a spoken name may mean, best first. */
  'rules.findStatus': command({
    host: 'main',
    title: 'Find status',
    input: z.object({ query: z.string(), project: z.string().optional() }),
    output: typed<StatusMatch[]>(),
  }),
  /** Window: "Notify me when…" for an issue (the shown one when no params). */
  'rules.forIssue': command({
    host: 'window',
    title: 'Notify me when…',
    palette: { section: 'rules', keywords: 'rule status alert watch issue' },
    input: z.object({ key: z.string() }).optional(),
  }),
  /**
   * Window: a rule draft in the rule dialog (Rule from an event's), to edit
   * and create: the Assistant's rule card's Edit….
   */
  'rules.openDraft': command({
    host: 'window',
    title: 'Edit rule draft',
    input: z.object({ rule, title: z.string().optional() }),
  }),
  // Rules (window): act on the selected rule.
  'rules.toggle': command({
    // The list pages' row keys (`ENTITY_LIST_KEYS`): view keys, run by the
    // page's list on the row under its cursor.
    keys: 'Space',
    host: 'window',
    title: 'Turn rule on/off',
    palette: { appliesTo: 'rule' },
    input: noInput,
  }),
};

const touched = [topics.rules(), topics.inbox()];

export const RULE_MUTATIONS = {
  /**
   * Adds a rule (its id is made by the caller) at the top of the list.
   * `apply`: also re-decides the stored changes (docs/rules.md › Saving:
   * stored changes), in the same undo step.
   */
  ruleCreate: mutation({
    access: 'setup',
    input: z.object({ rule, apply }),
    touches: touched,
  }),
  /**
   * Updates an existing rule; an unknown id is skipped, so a late autosave
   * can't bring back a rule that was deleted or undone. Editor autosaves pass
   * `undoable: false`. `apply`: also re-decide the stored changes, in the
   * same undo step.
   */
  ruleSave: mutation({
    access: 'setup',
    input: z.object({ rule, apply }),
    touches: touched,
  }),
  ruleDelete: mutation({
    access: 'setup',
    input: z.object({ ids }),
    touches: touched,
  }),
  /** Turns rules on or off (`enabled` absent: flips each). */
  ruleToggle: mutation({
    access: 'setup',
    input: z.object({ ids, enabled: z.boolean().optional() }),
    touches: touched,
  }),
  /** The whole list's new order, by id. */
  ruleReorder: mutation({
    access: 'setup',
    input: z.object({ ids }),
    touches: touched,
  }),
  /**
   * Adds or replaces rules from an imported file, by id; only `ids` of them
   * when given. Statuses are resolved against this Jira site.
   */
  rulesImport: mutation({
    access: 'setup',
    input: z.object({ rules: z.array(rule), ids: ids.optional() }),
    touches: touched,
  }),
  /**
   * Re-check Inbox: re-decides the stored changes with the saved rules (no
   * side effects): what no rule sends to Inbox any more leaves it.
   */
  rulesResort: mutation({
    access: 'setup',
    input: z.object({}),
    touches: touched,
  }),
  /** Copies a rule right below it, under `newId`. */
  ruleDuplicate: mutation({
    access: windowOnly('setup', 'library'),
    input: z.object({ id: z.string(), newId: z.string() }),
    touches: touched,
  }),
  /** Puts a built-in rule back as shipped. */
  ruleReset: mutation({
    access: windowOnly('setup', 'library'),
    input: z.object({ id: z.string() }),
    touches: touched,
  }),
  /** Replaces a status in every rule but `except` (the editor's "also change it"). */
  ruleReplaceStatus: mutation({
    access: windowOnly('setup', 'library'),
    input: z.object({
      from: status,
      to: status,
      except: z.string().optional(),
    }),
    touches: touched,
  }),
  /**
   * Dismisses a rule's Jira action waiting in the review: nothing is
   * written. Local only, undoable (the review opens on it again).
   */
  ruleAskDismiss: mutation({
    access: windowOnly('local', 'review'),
    input: z.object({ id: z.string() }),
    touches: [topics.inbox()],
  }),
};

export const RULE_QUERIES = {
  /** Every rule in list order, with match counts (Keep history for), and recent runs. */
  rules: query({
    worker: true,
    access: 'read',
    input: z.object({}),
    output: typed<RulesData>(),
    reads: ['rule_runs', 'rules', 'sync_state'],
    topic: () => topics.rules(),
  }),
  /** The newest applied runs one rule matched in, newest first (a rule chat's context). */
  ruleRuns: query({
    worker: true,
    access: 'read',
    input: z.object({
      id: z.string(),
      /** Clamped by the read (default 10, at most 50). */
      limit: z.number().optional(),
      before: z.number().optional(),
    }),
    output: typed<Page<RuleRunEntry>>(),
    reads: ['rule_runs', 'sync_state'],
    topic: () => topics.rules(),
  }),
  /**
   * Rules' Jira actions waiting for the user, oldest first: reviewed with
   * the change sets and MCP requests, in their dialog and `N to review`;
   * never Inbox.
   */
  ruleAsks: query({
    worker: true,
    access: 'review',
    input: z.object({}),
    output: typed<PendingRuleAsk[]>(),
    reads: ['rule_asks', 'rules'],
    topic: () => topics.inbox(),
  }),
};
