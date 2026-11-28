// Rules (docs/rules.md): the engine's dry run, the rule tools (draft, check)
// and the list's edits. Rules are local data: no outbox. A rule is taken as
// given and normalised where it's read or stored (`normalizeRule`), so the
// door lets through whatever that would turn into one.

import { z } from 'zod';
import { command, mutation, query, typed } from '../../operations';
import { topics } from '../../data/topics';
import type { Page } from '../../data/params';
import type { RulesData } from '../../data/rules';
import type { Rule } from '../../rules/model';
import type { RuleRunEntry, RunResult } from '../../rules/run';
import type { RuleCheck, RuleDraftResult, RuleSpec } from '../../rules/check';

/** Normalised by the handler or the store (`normalizeRule`), as before. */
const rule = typed<Rule>();
const ids = z.array(z.string());
/** `apply`: also re-decide the stored changes, in the same undo step. */
const apply = z.boolean().optional();

export const RULE_COMMANDS = {
  /**
   * A dry run of every kind of rule over the stored data: the given rules
   * (default: every enabled one) over the given issues (default: every
   * involved issue). Nothing is stored (MCP `preview_rules`).
   */
  'rules.run': command({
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
    host: 'main',
    title: 'Check rule',
    input: z.object({ rule, replaces: z.string().optional() }),
    output: typed<RuleCheck>(),
  }),
  /** Main: a rule built from an agent's description. */
  'rules.draft': command({
    host: 'main',
    title: 'Draft rule',
    // Built by the factory (`ruleFromSpec`), which says why one can't be a rule.
    input: z.object({ spec: typed<RuleSpec>() }),
    output: typed<RuleDraftResult>(),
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
    input: z.object({ rule, apply }),
    touches: touched,
  }),
  ruleDelete: mutation({
    input: z.object({ ids }),
    touches: touched,
  }),
  /** Turns rules on or off (`enabled` absent: flips each). */
  ruleToggle: mutation({
    input: z.object({ ids, enabled: z.boolean().optional() }),
    touches: touched,
  }),
  /** The whole list's new order, by id. */
  ruleReorder: mutation({
    input: z.object({ ids }),
    touches: touched,
  }),
  /**
   * Adds or replaces rules from an imported file, by id; only `ids` of them
   * when given. Statuses are resolved against this Jira site.
   */
  rulesImport: mutation({
    input: z.object({ rules: z.array(rule), ids: ids.optional() }),
    touches: touched,
  }),
  /**
   * Re-check Inbox: re-decides the stored changes with the saved rules (no
   * side effects): what no rule sends to Inbox any more leaves it.
   */
  rulesResort: mutation({
    input: z.object({}),
    touches: touched,
  }),
};

export const RULE_QUERIES = {
  /** Every rule in list order, with match counts (Keep history for), and recent runs. */
  rules: query({
    input: z.object({}),
    output: typed<RulesData>(),
    topic: () => topics.rules(),
  }),
  /** The newest applied runs one rule matched in, newest first (a rule chat's context). */
  ruleRuns: query({
    input: z.object({
      id: z.string(),
      /** Clamped by the read (default 10, at most 50). */
      limit: z.number().optional(),
      before: z.number().optional(),
    }),
    output: typed<Page<RuleRunEntry>>(),
    topic: () => topics.rules(),
  }),
};
