// Rule changes (docs/rules.md): every one, and re-sorting, goes through
// approval when "Ask before write tools" is on.

import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { plural } from '../../../shared/format';
import { normalizeRule, parseRulesFile } from '../../../shared/rules/normalize';
import type { Rule } from '../../../shared/rules/model';
import type { McpToolDef } from '../types';
import { NOT_A_RULE, ruleIds, WHEN_KINDS_TEXT } from './rule-helpers';
import { RULE_MUTATIONS } from '../../../shared/features/rules/operations';
import {
  allRules,
  fieldsOf,
  ok,
  requireRules,
  rulesPhrase,
  tool,
  writeOrAsk,
  type McpToolDeps,
} from './shared';

/**
 * Import replaces by id, keeps a built-in's flag and resolves statuses; Save
 * re-decides stored changes in the same step. All are undoable.
 */
function saveCall(rule: Rule, existing: Rule | undefined, apply?: boolean) {
  if (!existing)
    return { mutation: 'ruleCreate', params: { rule, apply } } as const;
  if (apply) {
    return {
      mutation: 'ruleSave',
      params: { rule: { ...rule, builtIn: existing.builtIn }, apply },
    } as const;
  }
  return { mutation: 'rulesImport', params: { rules: [rule] } } as const;
}

const rulesSave = (deps: McpToolDeps) =>
  tool({
    name: 'save_rule',
    calls: ['ruleCreate', 'ruleSave', 'rulesImport'],
    assistantLeftOut: 'proposes',
    description: `Adds a rule (at the top of the list) or replaces the one with the same id, from a rule object as draft_rule or get_rule returns it; omit \`id\` to add a new one. ${WHEN_KINDS_TEXT} What its \`when\` doesn't allow is dropped (event rows on other kinds, Hide or Clear off change rules, Jira actions on day rules, ...); get_rule shows what was saved. The last step after draft_rule and check_rule: when the check found a duplicate, save nothing; when it found \`extends\`, save that rule with the new keys added to its Issue is instead. Statuses are matched to this Jira site's by id, then name; a rule naming an unknown status is saved turned off with a problem. \`apply\` answers check_rule's \`impact\`: true also re-decides the stored changes of the last 30 days with it, in the same change; otherwise it applies to new changes only. May wait for approval.`,
    input: {
      rule: z
        .record(z.string(), z.unknown())
        .describe('A rule object, as draft_rule or get_rule returns one.'),
      apply: z
        .boolean()
        .optional()
        .describe(
          "Also re-decide the stored changes check_rule's `impact` counted (default false). Ask the user first.",
        ),
    },
    run: ({ rule: raw, apply }, caller) => {
      const rules = allRules(deps);
      const incoming = normalizeRule({ ...raw, id: raw.id ?? randomUUID() });
      if (!incoming) throw new Error(NOT_A_RULE);
      // Only the app makes built-ins.
      const { builtIn: _builtIn, ...rule } = incoming;
      const existing = rules.find((r) => r.id === rule.id);
      const applying = apply ? ', applied to stored changes' : '';
      return writeOrAsk(deps, caller, {
        tool: 'save_rule',
        args: { rule, ...(apply ? { apply } : {}) },
        call: saveCall(rule, existing, apply),
        summary:
          (existing
            ? `Update rule “${existing.name}”${existing.builtIn ? ' (built-in)' : ''}`
            : `Add rule “${rule.name}”`) + applying,
      });
    },
  });

const rulesImport = (deps: McpToolDeps) =>
  tool({
    name: 'import_rules',
    calls: ['rulesImport'],
    assistantLeftOut: 'proposes',
    description:
      "Adds rules from an export file's content (export_rules's `file`, as an object or a JSON string, or just an array of rules), replacing rules with the same id; only `ids` of them when given. Statuses are matched to this site's; unknown ones leave a rule off with a problem. May wait for approval.",
    input: {
      file: z
        .union([
          z.string(),
          z.array(z.unknown()),
          z.record(z.string(), z.unknown()),
        ])
        .describe(
          'The rules file: `{ rules: [...] }`, a rules array, or that JSON as text.',
        ),
      ids: ruleIds
        .optional()
        .describe('Only the rules in the file with these ids.'),
    },
    run: ({ file, ids }, caller) => {
      const incoming = parseRulesFile(
        typeof file === 'string' ? file : JSON.stringify(file),
      ).map(({ builtIn: _builtIn, ...rule }) => rule);
      const chosen = ids
        ? incoming.filter((r) => ids.includes(r.id))
        : incoming;
      if (chosen.length === 0) {
        throw new Error(
          ids
            ? 'None of those ids are in the file.'
            : 'The file has no rules in it.',
        );
      }
      const existing = allRules(deps);
      const replaced = existing.filter((r) =>
        chosen.some((c) => c.id === r.id),
      );
      const replacing = replaced.length
        ? `, replacing ${replaced.map((r) => `“${r.name}”${r.builtIn ? ' (built-in)' : ''}`).join(', ')}`
        : '';
      return writeOrAsk(deps, caller, {
        tool: 'import_rules',
        args: { rules: chosen, ...(ids ? { ids } : {}) },
        call: { mutation: 'rulesImport', params: { rules: chosen } },
        summary:
          (chosen.length === 1
            ? `Import rule “${chosen[0].name}”`
            : `Import ${plural(chosen.length, 'rule')}`) + replacing,
      });
    },
  });

export function ruleChangeTools(deps: McpToolDeps): McpToolDef[] {
  return [
    rulesSave(deps),

    tool({
      name: 'delete_rules',
      calls: ['ruleDelete'],
      assistantLeftOut: 'proposes',
      description:
        "Deletes rules. Built-in rules can't be deleted, only turned off with set_rules_enabled. May wait for approval.",
      input: fieldsOf(RULE_MUTATIONS.ruleDelete, { ids: ruleIds }),
      run: ({ ids }, caller) => {
        const rules = allRules(deps);
        requireRules(rules, ids);
        const builtIn = rules.filter((r) => ids.includes(r.id) && r.builtIn);
        if (builtIn.length) {
          throw new Error(
            `${builtIn.map((r) => `“${r.name}”`).join(', ')} ${builtIn.length === 1 ? 'is a built-in rule' : 'are built-in rules'} and can't be deleted; turn ${builtIn.length === 1 ? 'it' : 'them'} off with set_rules_enabled instead.`,
          );
        }
        return writeOrAsk(deps, caller, {
          tool: 'delete_rules',
          args: { ids },
          call: { mutation: 'ruleDelete', params: { ids } },
          summary: `Delete ${rulesPhrase(rules, ids)}`,
        });
      },
    }),

    tool({
      name: 'set_rules_enabled',
      calls: ['ruleToggle'],
      assistantLeftOut: 'proposes',
      description: 'Turns rules on or off. May wait for approval.',
      input: fieldsOf(RULE_MUTATIONS.ruleToggle, {
        ids: ruleIds,
        enabled: z
          .boolean()
          .describe('true to turn them on, false to turn them off.'),
      }),
      run: ({ ids, enabled }, caller) => {
        const rules = allRules(deps);
        requireRules(rules, ids);
        const changing = ids.filter(
          (id) => rules.find((r) => r.id === id)?.enabled !== enabled,
        );
        if (changing.length === 0) {
          return ok({
            status: 'done',
            message: `Nothing to change: ${rulesPhrase(rules, ids)} ${ids.length === 1 ? 'is' : 'are'} already ${enabled ? 'on' : 'off'}.`,
          });
        }
        return writeOrAsk(deps, caller, {
          tool: 'set_rules_enabled',
          args: { ids: changing, enabled },
          call: { mutation: 'ruleToggle', params: { ids: changing, enabled } },
          summary: `Turn ${enabled ? 'on' : 'off'} ${rulesPhrase(rules, changing)}`,
        });
      },
    }),

    tool({
      name: 'reorder_rules',
      calls: ['ruleReorder'],
      assistantLeftOut: 'proposes',
      description:
        'Sets the order rules run in (top first), by id. Rules left out keep their order after the ones given. May wait for approval.',
      input: { ids: ruleIds.describe('Rule ids in the new order.') },
      run: ({ ids }, caller) => {
        const rules = allRules(deps);
        requireRules(rules, ids);
        const rest = rules.filter((r) => !ids.includes(r.id)).map((r) => r.id);
        const order = [...new Set(ids), ...rest];
        if (order.every((id, i) => rules[i]?.id === id)) {
          return ok({
            status: 'done',
            message: 'Nothing to change: the rules are already in that order.',
          });
        }
        return writeOrAsk(deps, caller, {
          tool: 'reorder_rules',
          args: { ids },
          call: { mutation: 'ruleReorder', params: { ids: order } },
          summary: 'Reorder the rules',
        });
      },
    }),

    rulesImport(deps),

    tool({
      name: 'apply_rules',
      calls: ['rulesResort'],
      assistantLeftOut: 'proposes',
      description:
        'Re-check Inbox: re-decides the stored changes with the current rules (normally rule changes apply to new changes only). Brings in what a rule sends to Inbox and takes out what no rule sends there any more (a rule turned off, edited or deleted, or one that hides or clears it). Done and Not mine stay done. No notifications or Jira changes. May wait for approval.',
      input: {},
      run: (_args, caller) =>
        writeOrAsk(deps, caller, {
          tool: 'apply_rules',
          args: {},
          call: { mutation: 'rulesResort', params: {} },
          summary: 'Re-check Inbox with the current rules',
        }),
    }),
  ];
}
