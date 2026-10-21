// Rule tools (docs/rules.md): read the list, export it, look at runs; find a
// status, draft a rule from a description, check it and test a change; and
// change rules. Every change to rules and re-sorting go through approval
// when "Ask before write tools" is on.

import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import type { CommandParams } from '../../../shared/commands';
import { plural } from '../../../shared/format';
import {
  normalizeRule,
  parseRulesFile,
  toRulesFile,
} from '../../../shared/rules/normalize';
import { resolvedStatus } from '../../../shared/rules/agent';
import type { RuleSpec, TestChange } from '../../../shared/rules/check';
import {
  ME,
  type ChangeKind,
  type Rule,
  type StatusRef,
} from '../../../shared/rules/model';
import { warningText } from '../../../shared/rules/text';
import type { McpToolDef } from '../types';
import {
  allRules,
  issueKey,
  ok,
  read,
  requireRules,
  rulesPhrase,
  tool,
  writeOrAsk,
  type McpToolDeps,
} from './shared';

const ruleIds = z
  .array(z.string().min(1))
  .min(1)
  .describe('Rule ids, as rules_list returns them.');

const NOT_A_RULE =
  "That isn't a rule. Build one with rules_draft, or start from rules_get on an existing rule for the shape.";

const CHANGE_KINDS = [
  'status',
  'comment',
  'mention',
  'assigned',
  'created',
  'unassigned',
  'link',
  'field',
  'any',
] as const satisfies readonly ChangeKind[];

const TEST_KINDS = CHANGE_KINDS.filter(
  (kind): kind is Exclude<(typeof CHANGE_KINDS)[number], 'any'> =>
    kind !== 'any',
) as [Exclude<ChangeKind, 'any'>, ...Exclude<ChangeKind, 'any'>[]];

/** A status by name (resolved as rules_find_status does), or as a ref. */
const statusInput = z.union([
  z.string().min(1),
  z.object({ id: z.string(), name: z.string().min(1) }),
]);

const person = z
  .object({ id: z.string().min(1), name: z.string().min(1) })
  .describe('A person: their Jira account id (find_people) and name.');

/**
 * A rule's `when`, the one choice that decides what it looks at
 * (docs/rules.md › Model), as the tools describe it.
 */
const WHEN_KINDS_TEXT =
  "A rule's `when.kind` decides what it looks at: `change` (each new change from Jira: What happened in `event`, optional On issues where in `if`; Inbox, Hide or Clear; Stop other rules), `state` (\"while an issue is …\": each of the user's issues as it is, after each sync; `if` only; `noUpdateDays` counts working days; an Inbox item while it holds, side effects once when it starts to hold), `day` (each recent day by the user's working days and days off: `loggedTime` in hours, or `\"workday\"` for the working hours' length; Inbox, Notify, Snooze, Ask the Assistant), `summary` (`{ kind: 'summary', days, at }`, e.g. weekdays at 09:00: the issues matching `if` then, one notification and one optional Inbox item listing them, every slot that has matches).";

export function ruleTools(deps: McpToolDeps): McpToolDef[] {
  const needsConnection = <T>(value: T | undefined): T => {
    if (value === undefined || value === null)
      throw new Error('Connect Relay to Jira to run rules.');
    return value;
  };

  return [
    tool({
      name: 'rules_list',
      mode: 'read',
      description: `The user's rules in list order (they run top to bottom), each with id, name, whether it's on, its \`when\` and any problem. ${WHEN_KINDS_TEXT} Use rules_get for one rule's full conditions and actions.`,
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
      name: 'rules_get',
      mode: 'read',
      description: `One rule in full (\`when\`, event and issue conditions, actions, options), in the same JSON shape rules_save takes and rules_export writes. ${WHEN_KINDS_TEXT}`,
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
      name: 'rules_run',
      mode: 'read',
      description:
        "A dry run of the rules over the stored data: change rules over the stored changes, state and day rules over the issues and workdays as they are now, summary rules as if their time had come. Returns the engine's result per subject: which rules matched, each condition's trace and what each action would do. Nothing changes and nothing notifies. To apply the rules to the stored changes, use rules_resort (Re-check Inbox); to see what one change would do, rules_test.",
      input: {
        ruleIds: ruleIds
          .optional()
          .describe('Only these rules (default: every rule that is on).'),
        issueKeys: z
          .array(z.string().min(1))
          .min(1)
          .optional()
          .describe('Only these issues (default: every involved issue).'),
      },
      run: async ({ ruleIds: only, issueKeys }) => {
        const rules = allRules(deps);
        if (only) requireRules(rules, only);
        const params: CommandParams<'rules.run'> = {
          ruleIds: only,
          issueKeys: issueKeys?.map((k) => k.toUpperCase()),
        };
        return ok(
          needsConnection(await deps.commands.run('rules.run', params, null)),
        );
      },
    }),

    // From words (docs/rules.md › From the Assistant and MCP): the model
    // describes a rule; these build and check it. It never writes the JSON.

    tool({
      name: 'rules_find_status',
      mode: 'read',
      description:
        'Matches a spoken status ("ready to test dev") against the statuses stored for the user\'s projects, ignoring case, spaces and punctuation, best first. Each match has the `status` to use (`{ id, name }`; an empty id means the name is several statuses across projects and the rule matches it by name), its `projects`, `category` and a `score` (1 = the same name). Step 1 for any rule that names a status: when there is no single match with score 1, ask the user which one they mean before drafting; never guess. rules_draft resolves names the same way.',
      input: {
        query: z.string().min(1).describe('The status as the user said it.'),
        project: z
          .string()
          .min(1)
          .optional()
          .describe("Only this project's statuses (a project key)."),
      },
      run: async ({ query, project }) =>
        ok({
          matches: needsConnection(
            await deps.commands.run(
              'rules.findStatus',
              { query, ...(project ? { project } : {}) },
              null,
            ),
          ),
        }),
    }),

    tool({
      name: 'rules_draft',
      mode: 'read',
      description:
        'Builds a change rule ("when something changes") from a short description, through the app\'s rule factory, and returns it with its sentence. Nothing is saved. It only builds change rules: for a rule on an issue\'s state, a workday or a summary at a set time, start from rules_get on a similar rule or tell the user to make it in Rules. Status names resolve as rules_find_status does; any that don\'t (unknown or ambiguous) come back in `unresolved` with their candidates and no rule: ask the user, then draft again with the chosen name or its `{ id, name }`. When the user names issues ("when PAY-12 moves to …"), pass `issues` (a rule for specific issues); when they speak of every issue ("whenever anything of mine moves to …"), leave it out and use `role` or `projects`. `by` defaults to `others` (the user\'s own changes don\'t count). Next: rules_check on the returned rule.',
      input: {
        name: z
          .string()
          .min(1)
          .optional()
          .describe(
            'A name for the rule (default: made from the description).',
          ),
        issues: z
          .array(z.string().min(1))
          .optional()
          .describe('Issue is: only these issues (keys).'),
        projects: z
          .array(z.string().min(1))
          .optional()
          .describe('Only issues in these projects (keys).'),
        change: z
          .enum(CHANGE_KINDS)
          .describe(
            'The change is: status, comment, mention (in a comment, the description or a text field, on any issue), assigned (to me), created (assigned to me), unassigned (the assignee changed away from me), link (a linked issue moved; narrow it with `linkRelation`), field (another field; an unassignment is one too), or any.',
          ),
        statusFrom: z
          .array(statusInput)
          .optional()
          .describe('Status moved from (any of), for `status` changes.'),
        statusTo: z
          .array(statusInput)
          .optional()
          .describe('Status moved to (any of), for `status` changes.'),
        field: z
          .string()
          .min(1)
          .optional()
          .describe("For `field` changes: the field's name."),
        linkRelation: z
          .array(z.string().min(1))
          .optional()
          .describe(
            "For `link` changes, the link as the user's issue reads it (any of): `is blocked by` (the moved issue blocks theirs: a blocker moved), `blocks`, `relates to`, …",
          ),
        by: z
          .union([z.enum(['others', 'me', 'anyone']), person])
          .optional()
          .describe(
            'Changed by: `others` (default), `me`, `anyone`, or one person (an account id from find_people, with the name).',
          ),
        role: z
          .array(z.enum(['assignee', 'reporter', 'watcher']))
          .optional()
          .describe('My role on the issue is any of these.'),
        then: z
          .object({
            level: z
              .enum(['inbox', 'hide', 'clear'])
              .describe(
                '`inbox` sends the change to Inbox, `hide` keeps it out, `clear` takes its issue out of Inbox.',
              ),
            reason: z
              .string()
              .optional()
              .describe(
                'For `inbox`: Inbox\'s "Here because" (default: from the change).',
              ),
            notify: z
              .boolean()
              .optional()
              .describe('Also show a desktop notification.'),
          })
          .describe('What the rule does.'),
      },
      run: async ({ then, ...rest }) => {
        const spec: RuleSpec = {
          ...rest,
          then: {
            level: then.level === 'inbox' ? 'needs_me' : then.level,
            ...(then.reason ? { reason: then.reason } : {}),
            ...(then.notify ? { notify: true } : {}),
          },
        };
        return ok(
          needsConnection(
            await deps.commands.run('rules.draft', { spec }, null),
          ),
        );
      },
    }),

    tool({
      name: 'rules_check',
      mode: 'read',
      description:
        "Checks a drafted rule against the saved ones before saving, over the draft's examples and the last 30 days. `warnings` lists only what is worth telling the user (empty when nothing is), each with its `kind` and a `text` to quote: `duplicate` (a saved rule already matches the same changes with the same actions: don't add another), `extends` (a rule for specific issues does the same for its keys: add the new keys to that rule's Issue is, with rules_save on that rule, instead of a new rule), `covered` (a saved rule already gives these changes the same level; `adds` is what the draft would add, e.g. Notify: tell the user what already does it, and save only if they want that addition), `blocked` (a rule above with Stop hides or clears them first), `shadows` (the draft stops and hides changes a rule below sends to Inbox), `noEffect` (a hide or clear without Stop: an Inbox rule still sends these to Inbox; turn on Stop and place it above), `neverMatches` (no change can satisfy the conditions), `noisy` (it would have sent many changes to Inbox in the last 30 days), `unknownIssues` (Issue is names keys that aren't the user's issues). Also the `examples` (made-up changes, whether the draft matches each, and where each lands with every rule) and `impact` (how many stored changes would come into or leave Inbox if it's saved: when not zero, ask the user whether to apply it to these and pass the answer as rules_save's `apply`). Nothing is saved.",
      input: {
        rule: z
          .record(z.string(), z.unknown())
          .describe('The rule, as rules_draft or rules_get returns it.'),
      },
      run: async ({ rule: raw }) => {
        const rule = normalizeRule({ ...raw, id: raw.id ?? randomUUID() });
        if (!rule) throw new Error(NOT_A_RULE);
        const check = needsConnection(
          await deps.commands.run('rules.check', { rule }, null),
        );
        return ok({
          ...check,
          warnings: check.warnings.map((warning) => ({
            ...warning,
            text: warningText(warning),
          })),
        });
      },
    }),

    tool({
      name: 'rules_test',
      mode: 'read',
      description:
        'Tests one change against every rule in order, as Rules › Test a change does: each rule\'s ✓ / ✗ per condition with the value seen, Stop, its actions, and the final level. Answers "why didn\'t this reach Inbox?" and "what would happen if …". On a stored issue or the made-up example issue; status names resolve as rules_find_status does. With `rule`, that draft is tested in its place (a new one at the top). Nothing changes.',
      input: {
        issue: issueKey
          .optional()
          .describe('A stored issue (default: the made-up example issue).'),
        kind: z.enum(TEST_KINDS).describe('The kind of change.'),
        statusFrom: statusInput.optional().describe('For status changes.'),
        statusTo: statusInput.optional().describe('For status changes.'),
        by: z
          .union([z.enum(['me', 'others']), person])
          .optional()
          .describe('Who made it (default: someone else).'),
        field: z
          .string()
          .min(1)
          .optional()
          .describe("For `field` changes: the field's name."),
        linkRelation: z
          .string()
          .min(1)
          .optional()
          .describe(
            'For `link` changes: the link as the issue reads it (`is blocked by`, `blocks`, `relates to`).',
          ),
        assignee: z
          .union([z.literal('me'), person])
          .optional()
          .describe(
            'For `assigned`: whom it went to (default: me). For `unassigned`: whom it went to instead (default: nobody).',
          ),
        rule: z
          .record(z.string(), z.unknown())
          .optional()
          .describe('A draft rule to test in its place.'),
      },
      run: async (args) => {
        const issue = args.issue?.toUpperCase();
        const project = issue?.slice(0, issue.lastIndexOf('-'));
        const status = async (value: string | StatusRef) => {
          if (typeof value !== 'string') return value;
          const matches =
            (await deps.commands.run(
              'rules.findStatus',
              { query: value, ...(project ? { project } : {}) },
              null,
            )) ?? [];
          const found = resolvedStatus(matches);
          if (found) return found;
          throw new Error(
            matches.length
              ? `“${value}” could be ${matches
                  .slice(0, 5)
                  .map((m) => `“${m.status.name}”`)
                  .join(', ')}. Ask which one, then pass that name.`
              : `No stored status is like “${value}”.`,
          );
        };
        const { by, assignee } = args;
        const change: TestChange = {
          ...(issue ? { issueKey: issue } : {}),
          kind: args.kind,
          ...(args.statusFrom
            ? { statusFrom: await status(args.statusFrom) }
            : {}),
          ...(args.statusTo ? { statusTo: await status(args.statusTo) } : {}),
          ...(by === 'me' ? { by: ME } : by && by !== 'others' ? { by } : {}),
          ...(args.field ? { field: args.field } : {}),
          ...(args.linkRelation ? { linkRelation: args.linkRelation } : {}),
          ...(assignee ? { assignee: assignee === 'me' ? ME : assignee } : {}),
        };
        let draft: Rule | undefined;
        if (args.rule) {
          draft =
            normalizeRule({ ...args.rule, id: args.rule.id ?? randomUUID() }) ??
            undefined;
          if (!draft) throw new Error(NOT_A_RULE);
        }
        const replaces =
          draft && allRules(deps).some((r) => r.id === draft.id)
            ? draft.id
            : undefined;
        return ok(
          needsConnection(
            await deps.commands.run(
              'rules.testChange',
              {
                change,
                ...(draft ? { draft } : {}),
                ...(replaces ? { replaces } : {}),
              },
              null,
            ),
          ),
        );
      },
    }),

    // Changes: approval when it's on.

    tool({
      name: 'rules_save',
      mode: 'write',
      description: `Adds a rule (at the top of the list) or replaces the one with the same id, from a rule object as rules_draft or rules_get returns it; omit \`id\` to add a new one. ${WHEN_KINDS_TEXT} What its \`when\` doesn't allow is dropped (event rows on other kinds, Hide or Clear off change rules, Jira actions on day rules, ...); rules_get shows what was saved. The last step after rules_draft and rules_check: when the check found a duplicate, save nothing; when it found \`extends\`, save that rule with the new keys added to its Issue is instead. Statuses are matched to this Jira site's by id, then name; a rule naming an unknown status is saved turned off with a problem. \`apply\` answers rules_check's \`impact\`: true also re-decides the stored changes of the last 30 days with it (in the same undo step); otherwise it applies to new changes only. May wait for approval.`,
      input: {
        rule: z
          .record(z.string(), z.unknown())
          .describe('A rule object, as rules_draft or rules_get returns one.'),
        apply: z
          .boolean()
          .optional()
          .describe(
            "Also re-decide the stored changes rules_check's `impact` counted (default false). Ask the user first.",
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
          tool: 'rules_save',
          args: { rule, ...(apply ? { apply } : {}) },
          // Import replaces by id, keeps a built-in's flag and resolves
          // statuses; Save re-decides stored changes in the same step. All
          // are undoable.
          call: !existing
            ? { mutation: 'ruleCreate', params: { rule, apply } }
            : apply
              ? {
                  mutation: 'ruleSave',
                  params: {
                    rule: { ...rule, builtIn: existing.builtIn },
                    apply,
                  },
                }
              : { mutation: 'rulesImport', params: { rules: [rule] } },
          summary:
            (existing
              ? `Update rule “${existing.name}”${existing.builtIn ? ' (built-in)' : ''}`
              : `Add rule “${rule.name}”`) + applying,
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
        'Re-check Inbox: re-decides the changes stored in the last 30 days with the current rules (normally rule changes apply to new changes only). Brings in what a rule sends to Inbox; takes an item out only when a rule explicitly hides or clears it. No notifications or Jira changes. May wait for approval.',
      input: {},
      run: (_args, caller) =>
        writeOrAsk(deps, caller, {
          tool: 'rules_resort',
          args: {},
          call: { mutation: 'rulesResort', params: {} },
          summary: 'Re-check Inbox with the current rules',
        }),
    }),
  ];
}
