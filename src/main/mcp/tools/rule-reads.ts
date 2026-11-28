// Rule reads (docs/rules.md): the list, one rule, the export file, the runs,
// and a dry run. None of them changes anything.

import { z } from 'zod';
import type { CommandParams } from '../../../shared/commands';
import { toRulesFile } from '../../../shared/rules/normalize';
import type { McpToolDef } from '../types';
import { needsConnection, ruleIds, WHEN_KINDS_TEXT } from './rule-helpers';
import {
  allRules,
  issueKeys,
  ok,
  read,
  requireRules,
  tool,
  type McpToolDeps,
} from './shared';

export function ruleReadTools(deps: McpToolDeps): McpToolDef[] {
  return [
    tool({
      name: 'list_rules',
      effect: 'read',
      description: `The user's rules in list order (they run top to bottom), each with id, name, whether it's on, its \`when\` and any problem. ${WHEN_KINDS_TEXT} Use get_rule for one rule's full conditions and actions.`,
      input: {},
      run: () => {
        const { data, syncedAt } = read(deps, 'rules', {});
        return ok({
          rules: data.rules.map(({ rule }) => ({
            id: rule.id,
            name: rule.name,
            enabled: rule.enabled,
            ...(rule.builtIn ? { builtIn: rule.builtIn } : {}),
            when: rule.when,
            actions: rule.then.map((a) => a.do),
            ...(rule.problem ? { problem: rule.problem } : {}),
          })),
          syncedAt,
        });
      },
    }),

    tool({
      name: 'get_rule',
      effect: 'read',
      description: `One rule in full (\`when\`, event and issue conditions, actions, options), in the same JSON shape save_rule takes and export_rules writes. ${WHEN_KINDS_TEXT}`,
      input: { id: z.string().min(1).describe('The rule id.') },
      run: ({ id }) => {
        const { data, syncedAt } = read(deps, 'rules', {});
        const entry = data.rules.find(({ rule }) => rule.id === id);
        if (!entry) {
          throw new Error(
            `No rule with id ${id}. Use list_rules to see the rules and their ids.`,
          );
        }
        return ok({ rule: entry.rule, syncedAt });
      },
    }),

    tool({
      name: 'export_rules',
      effect: 'read',
      description:
        "The rules as an export file's JSON (`{ app, kind: 'rules', version, exportedAt, rules }`), the format import_rules reads and the app's Import accepts. All rules, or only `ids`. Returns the content; it doesn't write a file.",
      input: {
        ids: ruleIds.optional().describe('Only these rules (default: all).'),
      },
      run: ({ ids }) => {
        const rules = allRules(deps);
        if (ids) requireRules(rules, ids);
        const chosen = ids ? rules.filter((r) => ids.includes(r.id)) : rules;
        return ok({
          file: toRulesFile(chosen),
          syncedAt: read(deps, 'rules', {}).syncedAt,
        });
      },
    }),

    tool({
      name: 'get_rule_history',
      effect: 'read',
      description:
        'Recent rule runs, newest first: when, what triggered them (`change`: new changes; `sync`: state and day rules after a sync; `schedule`: summary rules at their time, `catch-up` for slots missed while the app was closed), whether it was a dry run, and counts of subjects, matches and actions.',
      input: {
        limit: z
          .number()
          .int()
          .min(1)
          .max(20)
          .optional()
          .describe('At most this many (default 20).'),
      },
      run: ({ limit }) => {
        const { data, syncedAt } = read(deps, 'rules', {});
        return ok({ runs: data.runs.slice(0, limit ?? 20), syncedAt });
      },
    }),

    tool({
      name: 'preview_rules',
      calls: ['rules.run'],
      description:
        "A dry run of the rules over the stored data: change rules over the stored changes, state and day rules over the issues and workdays as they are now, summary rules as if their time had come. Returns the engine's result per subject: which rules matched, each condition's trace and what each action would do. Nothing changes and nothing notifies. To apply the rules to the stored changes, use apply_rules (Re-check Inbox).",
      input: {
        ids: ruleIds
          .optional()
          .describe('Only these rules (default: every rule that is on).'),
        keys: issueKeys
          .optional()
          .describe('Only these issues (default: every involved issue).'),
      },
      aliases: { ruleIds: 'ids' },
      run: async ({ ids: only, keys }) => {
        const rules = allRules(deps);
        if (only) requireRules(rules, only);
        const params: CommandParams<'rules.run'> = {
          ruleIds: only,
          issueKeys: keys?.map((k) => k.toUpperCase()),
        };
        return ok(
          needsConnection(await deps.commands.run('rules.run', params, null)),
        );
      },
    }),
  ];
}
