// Rule tools (docs/rules.md): read the list, export it, look at runs, dry run
// and preview; and change rules. Every change to rules, applying a dry run,
// re-sorting and a real run go through approval when "Ask before write tools"
// is on.

import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import type { CommandParams } from '../../../shared/commands';
import {
  normalizeRule,
  parseRulesFile,
  toRulesFile,
} from '../../../shared/rules/normalize';
import type { McpToolDef } from '../types';
import {
  allRules,
  ok,
  read,
  requireRules,
  requireWriteMode,
  rulesPhrase,
  tool,
  writeOrAsk,
  type McpToolDeps,
} from './shared';

const ruleIds = z
  .array(z.string().min(1))
  .min(1)
  .describe('Rule ids, as rules_list returns them.');

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

export function ruleTools(deps: McpToolDeps): McpToolDef[] {
  const needsConnection = <T>(value: T | undefined): T => {
    if (value === undefined || value === null)
      throw new Error('Connect JiraAssistant to Jira to run rules.');
    return value;
  };

  return [
    tool({
      name: 'rules_list',
      mode: 'read',
      description:
        "The user's rules in list order (they run top to bottom), each with id, name, whether it's on, its subject (`issue` or `day`), trigger types and any problem. Use rules_get for one rule's full conditions and actions.",
      input: {},
      run: () => {
        const { data, syncedAt } = read(deps, 'rules', {});
        return ok({
          rules: data.rules.map(({ rule }) => ({
            id: rule.id,
            name: rule.name,
            enabled: rule.enabled,
            ...(rule.builtIn ? { builtIn: rule.builtIn } : {}),
            subject: rule.subject,
            triggers: rule.on.map((t) => t.type),
            actions: rule.then.map((a) => a.do),
            ...(rule.problem ? { problem: rule.problem } : {}),
          })),
          syncedAt,
        });
      },
    }),

    tool({
      name: 'rules_get',
      mode: 'read',
      description:
        'One rule in full (triggers, event and issue conditions, actions, options), in the same JSON shape rules_save takes and rules_export writes.',
      input: { id: z.string().min(1).describe('The rule id.') },
      run: ({ id }) => {
        const { data, syncedAt } = read(deps, 'rules', {});
        const entry = data.rules.find(({ rule }) => rule.id === id);
        if (!entry) {
          throw new Error(
            `No rule with id ${id}. Use rules_list to see the rules and their ids.`,
          );
        }
        return ok({ rule: entry.rule, syncedAt });
      },
    }),

    tool({
      name: 'rules_export',
      mode: 'read',
      description:
        "The rules as an export file's JSON (`{ app, kind: 'rules', version, exportedAt, rules }`), the format rules_import reads and the app's Import accepts. All rules, or only `ids`. Returns the content; it doesn't write a file.",
      input: { ids: ruleIds.optional() },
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
      name: 'rules_history',
      mode: 'read',
      description:
        'Recent rule runs, newest first: when, what triggered them (change, sync, schedule, on demand, ...), whether it was a dry run, and counts of subjects, matches and actions.',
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
      name: 'rules_run',
      mode: 'read',
      description:
        "Runs rules on demand and returns the engine's result per subject: which rules matched, each condition's trace and what each action did or would do. A dry run by default (nothing changes). `dryRun: false` really applies the actions; that's a write and may wait for the user's approval. Use rules_preview instead to see the result as Needs me items.",
      input: {
        ruleIds: ruleIds
          .optional()
          .describe('Only these rules (default: every rule that is on).'),
        issueKeys: z
          .array(z.string().min(1))
          .min(1)
          .optional()
          .describe('Only these issues (default: every involved issue).'),
        dryRun: z
          .boolean()
          .default(true)
          .describe('false to apply the actions for real.'),
      },
      run: async ({ ruleIds: only, issueKeys, dryRun }, caller) => {
        const rules = allRules(deps);
        if (only) requireRules(rules, only);
        const params: CommandParams<'rules.run'> = {
          ruleIds: only,
          issueKeys: issueKeys?.map((k) => k.toUpperCase()),
          dryRun,
        };
        if (dryRun) {
          return ok(
            needsConnection(await deps.commands.run('rules.run', params, null)),
          );
        }
        requireWriteMode(deps, caller);
        const which = only ? rulesPhrase(rules, only) : 'every rule that is on';
        const over = issueKeys
          ? ` on ${issueKeys.length === 1 ? issueKeys[0] : plural(issueKeys.length, 'issue')}`
          : '';
        return writeOrAsk(deps, caller, {
          tool: 'rules_run',
          args: { ruleIds: only, issueKeys, dryRun },
          call: { command: 'rules.run', params },
          summary: `Run ${which}${over} for real`,
        });
      },
    }),

    tool({
      name: 'rules_preview',
      mode: 'read',
      description:
        'A dry run shown as Needs me would look: the items the rules would add (`enters`), take out (`leaves`) or ask about (`asks`), compared with now, each with the rules that matched. Nothing changes. To make some of these changes, pass their `item.id`s to rules_apply_preview with the same `ruleIds`.',
      input: {
        ruleIds: ruleIds
          .optional()
          .describe('Only these rules (default: every rule that is on).'),
      },
      run: async ({ ruleIds: only }) => {
        if (only) requireRules(allRules(deps), only);
        return ok(
          needsConnection(
            await deps.commands.run('rules.preview', { ruleIds: only }, null),
          ),
        );
      },
    }),

    // Changes: approval when it's on.

    tool({
      name: 'rules_save',
      mode: 'write',
      description:
        "Adds a rule (at the top of the list) or replaces the one with the same id, from a rule object in rules_get's shape; omit `id` to add a new one. Statuses are matched to this Jira site's by id, then name; a rule naming an unknown status is saved turned off with a problem. Changes apply to new events only (rules_resort re-decides stored ones). May wait for approval.",
      input: {
        rule: z
          .record(z.string(), z.unknown())
          .describe('A rule object, as rules_get returns one.'),
      },
      run: ({ rule: raw }, caller) => {
        const rules = allRules(deps);
        const incoming = normalizeRule({ ...raw, id: raw.id ?? randomUUID() });
        if (!incoming)
          throw new Error(
            "That isn't a rule. Start from rules_get on an existing rule for the shape.",
          );
        // Only the app makes built-ins.
        const { builtIn: _builtIn, ...rule } = incoming;
        const existing = rules.find((r) => r.id === rule.id);
        return writeOrAsk(deps, caller, {
          tool: 'rules_save',
          args: { rule },
          // Import replaces by id, keeps a built-in's flag and resolves statuses; both are undoable.
          call: existing
            ? { mutation: 'rulesImport', params: { rules: [rule] } }
            : { mutation: 'ruleCreate', params: { rule } },
          summary: existing
            ? `Update rule “${existing.name}”${existing.builtIn ? ' (built-in)' : ''}`
            : `Add rule “${rule.name}”`,
        });
      },
    }),

    tool({
      name: 'rules_delete',
      mode: 'write',
      description:
        "Deletes rules. Built-in rules can't be deleted, only turned off with rules_toggle. May wait for approval.",
      input: { ids: ruleIds },
      run: ({ ids }, caller) => {
        const rules = allRules(deps);
        requireRules(rules, ids);
        const builtIn = rules.filter((r) => ids.includes(r.id) && r.builtIn);
        if (builtIn.length) {
          throw new Error(
            `${builtIn.map((r) => `“${r.name}”`).join(', ')} ${builtIn.length === 1 ? 'is a built-in rule' : 'are built-in rules'} and can't be deleted; turn ${builtIn.length === 1 ? 'it' : 'them'} off with rules_toggle instead.`,
          );
        }
        return writeOrAsk(deps, caller, {
          tool: 'rules_delete',
          args: { ids },
          call: { mutation: 'ruleDelete', params: { ids } },
          summary: `Delete ${rulesPhrase(rules, ids)}`,
        });
      },
    }),

    tool({
      name: 'rules_toggle',
      mode: 'write',
      description: 'Turns rules on or off. May wait for approval.',
      input: {
        ids: ruleIds,
        enabled: z
          .boolean()
          .describe('true to turn them on, false to turn them off.'),
      },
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
          tool: 'rules_toggle',
          args: { ids: changing, enabled },
          call: { mutation: 'ruleToggle', params: { ids: changing, enabled } },
          summary: `Turn ${enabled ? 'on' : 'off'} ${rulesPhrase(rules, changing)}`,
        });
      },
    }),

    tool({
      name: 'rules_reorder',
      mode: 'write',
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
          tool: 'rules_reorder',
          args: { ids },
          call: { mutation: 'ruleReorder', params: { ids: order } },
          summary: 'Reorder the rules',
        });
      },
    }),

    tool({
      name: 'rules_import',
      mode: 'write',
      description:
        "Adds rules from an export file's content (rules_export's `file`, as an object or a JSON string, or just an array of rules), replacing rules with the same id; only `ids` of them when given. Statuses are matched to this site's; unknown ones leave a rule off with a problem. May wait for approval.",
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
          tool: 'rules_import',
          args: { rules: chosen, ...(ids ? { ids } : {}) },
          call: { mutation: 'rulesImport', params: { rules: chosen } },
          summary:
            (chosen.length === 1
              ? `Import rule “${chosen[0].name}”`
              : `Import ${plural(chosen.length, 'rule')}`) + replacing,
        });
      },
    }),

    tool({
      name: 'rules_resort',
      mode: 'write',
      description:
        'Re-decides the events already stored with the current rules, so Needs me reflects rule changes made since (normally they apply to new events only). No notifications or Jira changes. May wait for approval.',
      input: {},
      run: (_args, caller) =>
        writeOrAsk(deps, caller, {
          tool: 'rules_resort',
          args: {},
          call: { mutation: 'rulesResort', params: {} },
          summary: 'Apply the current rules to existing events',
        }),
    }),

    tool({
      name: 'rules_apply_preview',
      mode: 'write',
      description:
        "Makes some of a dry run's changes: the items whose `item.id`s you pass, from rules_preview with the same `ruleIds`. Never re-notifies past events. Returns how many items changed. May wait for approval.",
      input: {
        itemIds: z
          .array(z.string().min(1))
          .min(1)
          .describe('`item.id`s from rules_preview.'),
        ruleIds: ruleIds
          .optional()
          .describe('The same ruleIds the preview used.'),
      },
      run: ({ itemIds, ruleIds: only }, caller) => {
        if (only) requireRules(allRules(deps), only);
        return writeOrAsk(deps, caller, {
          tool: 'rules_apply_preview',
          args: { itemIds, ruleIds: only },
          call: {
            command: 'rules.applyPreview',
            params: { ruleIds: only, itemIds },
          },
          summary: `Apply ${plural(itemIds.length, 'dry-run change')}`,
        });
      },
    }),
  ];
}
