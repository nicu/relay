// The Assistant's rule tools (docs/rules.md › From the Assistant and MCP;
// docs/assistant.md › Rule tools): offered in every conversation beside the
// code tools, with or without a linked repository. They run in main, as the
// data tools do (`tool` → `toolResult`): `rules_list` and `rules_get` are
// the MCP server's own; the others run the rules feature's commands by id
// (`rules.findStatus`, `rules.draft`, `rules.check`, `rules.testChange`). In
// place of MCP's `rules_save` the Assistant has `rules_propose`, which saves
// nothing: it puts a rule card on the turn's answer for the user to create,
// edit or dismiss.

import { z } from 'zod';
import type { MessageRule } from '../../shared/conversations';
import type {
  RuleCheck,
  RuleExample,
  StatusMatch,
  TestChange,
  Verdict,
} from '../../shared/rules/check';
import { ME, type Rule, type StatusRef } from '../../shared/rules/model';
import { normalizeRule } from '../../shared/rules/normalize';
import { ruleSentence, warningText } from '../../shared/rules/text';
import type { CommandBus } from '../core/commands';
import type { Queries } from '../data/queries';
import { fail, ok, tool } from '../mcp/tools/shared';
import type { McpToolDef, McpToolset } from '../mcp/types';

export interface RuleToolDeps {
  commands: CommandBus;
  queries: Queries;
  /** The MCP server's tools: `rules_list` and `rules_get` come from there. */
  mcpTools: McpToolset;
  /** Puts the card on the running turn's answer (the last one wins). */
  propose: (proposal: MessageRule) => void;
}

/** Every rule tool's name starts so; MCP's own are left out of data tools. */
export const RULE_TOOL_PREFIX = 'rules_';

/** The MCP tools the Assistant takes as they are. */
const FROM_MCP = ['rules_list', 'rules_get'];

const CHANGE_KINDS = [
  'any',
  'status',
  'comment',
  'mention',
  'assigned',
  'created',
  'unassigned',
  'link',
  'field',
] as const;

const person = z.object({
  id: z.string().min(1).describe('The Jira account id.'),
  name: z.string().min(1),
});

const ruleInput = z
  .record(z.string(), z.unknown())
  .describe('A rule object exactly as rules_draft (or rules_get) returned it.');

/** A rule as one line: "When the change is Status change … → Inbox". */
export const sentenceOf = (rule: Rule) =>
  ruleSentence(rule)
    .map((token) => token.text)
    .join(' ');

/** An example or verdict, short enough for the model. */
const verdictForModel = (verdict: Verdict | RuleExample) => ({
  text: verdict.text,
  ...(verdict.issueKey ? { issue: verdict.issueKey } : {}),
  ...('kind' in verdict ? { kind: verdict.kind } : {}),
  matched: verdict.matched,
  ...(verdict.decidedBy ? { decidedBy: verdict.decidedBy } : {}),
  ...(verdict.level ? { level: verdict.level } : {}),
  ...(verdict.levelRule ? { levelRule: verdict.levelRule.name } : {}),
  notifies: verdict.notifies,
  ...(verdict.notes.length ? { notes: verdict.notes } : {}),
});

/** `rules.check`'s result as the model reads it. */
const checkForModel = (check: RuleCheck) => ({
  warnings: check.warnings.map((warning) => ({
    ...warning,
    text: warningText(warning),
  })),
  examples: check.examples.map(verdictForModel),
  storedChanges: {
    comesIn: check.impact.comesIn,
    leaves: check.impact.leaves,
  },
});

export function assistantRuleTools(deps: RuleToolDeps): McpToolDef[] {
  const { commands } = deps;

  /** A rule from the model's input; null when it isn't one. */
  const ruleFrom = (value: unknown): Rule | null => normalizeRule(value);

  /** A spoken status as a ref: the best stored match, else the name alone. */
  const statusRef = async (
    name: string,
    project?: string,
  ): Promise<StatusRef> => {
    const matches = (await commands.run(
      'rules.findStatus',
      { query: name, ...(project ? { project } : {}) },
      null,
    )) as StatusMatch[] | undefined;
    return matches?.[0]?.status ?? { id: '', name };
  };

  const mine = [
    tool({
      name: 'rules_find_status',
      mode: 'read',
      description:
        'Matches a status the user said ("ready to test dev") against the statuses Relay holds, ignoring case, spaces and punctuation, best first: each with its projects and category. Call it for every status before rules_draft. One clear match: use its name. Several unrelated close matches, or none: ask the user which they mean before drafting.',
      input: {
        query: z.string().min(1).describe('The status as the user said it.'),
        project: z
          .string()
          .optional()
          .describe('A project key, to prefer its statuses.'),
      },
      run: async ({ query, project }) => {
        const matches = await commands.run(
          'rules.findStatus',
          { query, ...(project ? { project } : {}) },
          null,
        );
        return ok({ matches: matches ?? [] });
      },
    }),

    tool({
      name: 'rules_draft',
      mode: 'read',
      description:
        'Builds a change rule ("when something changes") from a short description; you never write a rule\'s JSON yourself. It only builds change rules: for a rule on an issue\'s state ("while an issue is …"), a workday, or a summary at a set time ("every weekday at 9"), say the user can make it in Rules. Returns the rule, its sentence, and any name it couldn\'t resolve (with candidates: ask the user). Name the issues when the user names issues (a rule for specific issues); leave `issues` out for a general rule when they speak of every issue ("whenever anything of mine moves to …"). Saves nothing: next, rules_check.',
      input: {
        name: z.string().optional().describe('A short name for the rule.'),
        issues: z
          .array(z.string().min(1))
          .optional()
          .describe('Issue keys: a rule for these issues only.'),
        projects: z.array(z.string().min(1)).optional(),
        change: z
          .enum(CHANGE_KINDS)
          .describe(
            'Which change it reacts to: `status`, `comment`, `mention` (in a comment, the description or a text field, on any issue), `assigned` (to me), `created` (assigned to me), `unassigned` (the assignee changed away from me), `link` (a linked issue moved), `field` (another field), `any` (every change).',
          ),
        statusFrom: z
          .array(z.string().min(1))
          .optional()
          .describe('Status names (as rules_find_status found them).'),
        statusTo: z.array(z.string().min(1)).optional(),
        field: z
          .string()
          .optional()
          .describe('`field` changes: the field’s name.'),
        linkRelation: z
          .array(z.string().min(1))
          .optional()
          .describe(
            '`link` changes: the link as the user’s issue reads it (any of): `is blocked by` (the moved issue blocks theirs: a blocker), `blocks`, `relates to`.',
          ),
        by: z
          .union([z.enum(['others', 'me', 'anyone']), person])
          .optional()
          .describe('Who made the change; `others` by default.'),
        role: z
          .array(z.enum(['assignee', 'reporter', 'watcher']))
          .optional()
          .describe("The user's role on the issue."),
        then: z.object({
          level: z
            .enum(['needs_me', 'hide', 'clear'])
            .describe(
              '`needs_me`: to Inbox; `hide`: kept out of Inbox; `clear`: taken out of Inbox.',
            ),
          reason: z
            .string()
            .optional()
            .describe('Inbox’s "Here because" ("Moved to Ready to test").'),
          notify: z
            .boolean()
            .optional()
            .describe('Also a desktop notification.'),
        }),
      },
      run: async (spec) => {
        const result = await commands.run('rules.draft', { spec }, null);
        if (!result) return fail('Drafting rules isn’t available.');
        return ok(result);
      },
    }),

    tool({
      name: 'rules_check',
      mode: 'read',
      description:
        "Checks a drafted rule against the saved rules and the last 30 days. `warnings` lists only what is worth telling the user (empty when nothing is), each with its `kind` and a `text` to quote: `duplicate` (a saved rule already does exactly this), `covered` (a saved rule already gives these changes the same level; this only adds what `adds` says), `extends` (a rule for specific issues does the same for its keys: add the new keys there instead), `blocked` (a rule above with Stop hides or clears them first), `shadows` (this rule stops and hides changes a rule below sends to Inbox), `noEffect` (a hide or clear without Stop: an Inbox rule still sends these to Inbox), `neverMatches` (no change can satisfy the conditions), `noisy` (it would have sent many changes to Inbox in the last 30 days), `unknownIssues` (Issue is names keys that are not the user's issues). Also the examples, and how many stored changes saving would move in Inbox. Duplicate or extends: propose changing that rule instead of a new one (rules_get it, change it, rules_propose it with its id). Covered: tell the user what already does it, and propose only if they still want it. neverMatches or noEffect: fix the rule before proposing it.",
      input: { rule: ruleInput },
      run: async ({ rule: value }) => {
        const rule = ruleFrom(value);
        if (!rule) return fail('That isn’t a rule. Use rules_draft’s rule.');
        const check = await commands.run('rules.check', { rule }, null);
        if (!check) return fail('Checking rules isn’t available.');
        return ok(checkForModel(check));
      },
    }),

    tool({
      name: 'rules_test',
      mode: 'read',
      description:
        'Every rule\'s verdict on one change, real or made up, in list order: what matched, the condition that decided, the level it lands at and the rule that set it. Answers "why didn\'t this reach Inbox?".',
      input: {
        issue: z
          .string()
          .optional()
          .describe('A stored issue key; absent: a made-up example issue.'),
        kind: z.enum(CHANGE_KINDS).exclude(['any']),
        statusFrom: z.string().optional().describe('A status name.'),
        statusTo: z.string().optional().describe('A status name.'),
        by: z
          .union([z.enum(['me', 'others']), person])
          .optional()
          .describe('Who made it; someone else by default.'),
        field: z.string().optional().describe('`field` changes: its name.'),
        linkRelation: z
          .string()
          .optional()
          .describe(
            '`link` changes: the link as the issue reads it (`is blocked by`, `blocks`).',
          ),
        assignee: z
          .union([z.literal('me'), person])
          .optional()
          .describe(
            '`assigned`: whom it went to; me by default. `unassigned`: whom it went to instead; nobody by default.',
          ),
      },
      run: async (args) => {
        const project = args.issue?.replace(/-\d+$/, '');
        const change: TestChange = {
          kind: args.kind,
          ...(args.issue ? { issueKey: args.issue.toUpperCase() } : {}),
          ...(args.statusFrom
            ? { statusFrom: await statusRef(args.statusFrom, project) }
            : {}),
          ...(args.statusTo
            ? { statusTo: await statusRef(args.statusTo, project) }
            : {}),
          ...(args.by === 'me'
            ? { by: ME }
            : args.by && args.by !== 'others'
              ? { by: args.by }
              : {}),
          ...(args.field ? { field: args.field } : {}),
          ...(args.linkRelation ? { linkRelation: args.linkRelation } : {}),
          ...(args.assignee === 'me'
            ? { assignee: ME }
            : args.assignee
              ? { assignee: args.assignee }
              : {}),
        };
        const verdict = await commands.run(
          'rules.testChange',
          { change },
          null,
        );
        if (!verdict) return fail('Testing rules isn’t available.');
        return ok({
          ...verdictForModel(verdict),
          rules: verdict.outcomes.length,
        });
      },
    }),

    tool({
      name: 'rules_propose',
      mode: 'read',
      description:
        'Shows the user a rule card under your answer: the rule as a sentence, what rules_check warned about, and Create rule, Edit… and Dismiss. Saves nothing; only the user creates it. Call it last, once rules_check is done, with rules_draft’s rule (or a saved rule, changed, with its id: the card then saves over that rule). One card per answer: a second call replaces the first. Then say in a sentence or two what the rule does and what the check found.',
      input: { rule: ruleInput },
      run: async ({ rule: value }) => {
        const rule = ruleFrom(value);
        if (!rule) return fail('That isn’t a rule. Use rules_draft’s rule.');
        const saved = deps.queries
          .rules({})
          .data.rules.find((entry) => entry.rule.id === rule.id)?.rule;
        let check: RuleCheck | undefined;
        try {
          check =
            (await commands.run('rules.check', { rule }, null)) ?? undefined;
        } catch {
          // The card still shows the rule; only its findings are missing.
        }
        deps.propose({
          rule,
          ...(check ? { check } : {}),
          ...(saved ? { replaces: { id: saved.id, name: saved.name } } : {}),
          state: 'proposed',
        });
        return ok({
          shown: saved
            ? `A card proposing to change “${saved.name}” is under your answer.`
            : 'A rule card is under your answer.',
          sentence: sentenceOf(rule),
          saved: false,
        });
      },
    }),
  ];

  const fromMcp = deps.mcpTools
    .tools()
    .filter((def) => FROM_MCP.includes(def.name) && def.mode === 'read');
  return [...fromMcp, ...mine];
}
