// Rules from words (docs/rules.md › From the Assistant and MCP): the model
// describes a rule; these build and check it. It never writes the JSON.
// Nothing here saves. The one definition: MCP clients and Relay's Assistant
// get these as they are; how a rule is then saved is the caller's
// (`save_rule` over MCP, the Assistant's `propose_rule` card).

import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { normalizeRule } from '../../../shared/rules/normalize';
import type {
  RuleCheck,
  RuleExample,
  RuleSpec,
} from '../../../shared/rules/check';
import type { ChangeKind } from '../../../shared/rules/model';
import { warningText } from '../../../shared/rules/text';
import type { McpToolDef } from '../types';
import { NOT_A_RULE, needsConnection } from './rule-helpers';
import { RULE_COMMANDS } from '../../../shared/features/rules/operations';
import { fieldsOf, ok, tool, type McpToolDeps } from './shared';

const CHANGE_KINDS = [
  'status',
  'comment',
  'mention',
  'assigned',
  'created',
  'unassigned',
  'release',
  'releaseRemoved',
  'link',
  'field',
  'any',
] as const satisfies readonly ChangeKind[];

/** A status by name (resolved as find_status does), or as a ref. */
const statusInput = z.union([
  z.string().min(1),
  z.object({ id: z.string(), name: z.string().min(1) }),
]);

const person = z
  .object({ id: z.string().min(1), name: z.string().min(1) })
  .describe('A person: their Jira account id (find_people) and name.');

const draftInput = {
  name: z
    .string()
    .min(1)
    .optional()
    .describe('A name for the rule (default: made from the description).'),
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
      'The change is: status, comment, mention (in a comment, the description or a text field, on any issue), assigned (to me), created (assigned to me), unassigned (the assignee changed away from me), release (a fix version added; `{release}` names it), releaseRemoved (a fix version taken away), link (a linked issue moved; narrow it with `linkRelation`), field (another field; an unassignment or a fix version change is one too), or any.',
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
    .array(z.enum(['assignee', 'reporter', 'watcher', 'contributor']))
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
};

/** An example without every rule's outcome: short enough for a model. */
const exampleForModel = (example: RuleExample) => ({
  text: example.text,
  ...(example.issueKey ? { issue: example.issueKey } : {}),
  kind: example.kind,
  ...(example.madeUp ? { madeUp: true } : {}),
  matched: example.matched,
  ...(example.decidedBy ? { decidedBy: example.decidedBy } : {}),
  ...(example.level ? { level: example.level } : {}),
  ...(example.levelRule ? { levelRule: example.levelRule.name } : {}),
  notifies: example.notifies,
  ...(example.notes.length ? { notes: example.notes } : {}),
});

/** `rules.check`'s result as a model reads it: each warning in words. */
const checkForModel = (check: RuleCheck) => ({
  warnings: check.warnings.map((warning) => ({
    ...warning,
    text: warningText(warning),
  })),
  examples: check.examples.map(exampleForModel),
  impact: check.impact,
});

export function ruleDraftingTools(deps: McpToolDeps): McpToolDef[] {
  return [
    tool({
      name: 'find_status',
      effect: 'read',
      description:
        'Matches a spoken status ("ready to test dev") against the statuses stored for the user\'s projects, ignoring case, spaces and punctuation, best first. Each match has the `status` to use (`{ id, name }`; an empty id means the name is several statuses across projects and the rule matches it by name), its `projects`, `category` and a `score` (1 = the same name). Step 1 for any rule that names a status: when there is no single match with score 1 (several unrelated close matches, or none), ask the user which one they mean before drafting; never guess. draft_rule resolves names the same way.',
      input: fieldsOf(RULE_COMMANDS['rules.findStatus'], {
        query: z.string().min(1).describe('The status as the user said it.'),
        project: z
          .string()
          .min(1)
          .optional()
          .describe("Only this project's statuses (a project key)."),
      }),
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
      name: 'draft_rule',
      calls: ['rules.draft'],
      description:
        'Builds a change rule ("when something changes") from a short description, through the app\'s rule factory, and returns it with its sentence; never write a rule\'s JSON yourself. Nothing is saved. It only builds change rules: for a rule on an issue\'s state ("while an issue is …"), a workday or a summary at a set time ("every weekday at 9"), start from get_rule on a similar rule or tell the user to make it in Rules. Status names resolve as find_status does; any that don\'t (unknown or ambiguous) come back in `unresolved` with their candidates and no rule: ask the user, then draft again with the chosen name or its `{ id, name }`. When the user names issues ("when PAY-12 moves to …"), pass `issues` (a rule for specific issues); when they speak of every issue ("whenever anything of mine moves to …"), leave it out and use `role` or `projects`. `by` defaults to `others` (the user\'s own changes don\'t count). Next: check_rule on the returned rule.',
      input: draftInput,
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
      name: 'check_rule',
      calls: ['rules.check'],
      description:
        "Checks a drafted rule against the saved ones before it is saved, over the draft's examples and the last 30 days. `warnings` lists only what is worth telling the user (empty when nothing is), each with its `kind` and a `text` to quote: `duplicate` (a saved rule already matches the same changes with the same actions: don't add another), `extends` (a rule for specific issues does the same for its keys: add the new keys to that rule's Issue is instead of a new rule: get_rule it, add them, keep its id), `covered` (a saved rule already gives these changes the same level; `adds` is what the draft would add, e.g. Notify: tell the user what already does it, and go on only if they want that addition), `blocked` (a rule above with Stop hides or clears them first), `shadows` (the draft stops and hides changes a rule below sends to Inbox), `noEffect` (a hide or clear without Stop: an Inbox rule still sends these to Inbox; turn on Stop and place it above), `neverMatches` (no change can satisfy the conditions), `noisy` (it would have sent many changes to Inbox in the last 30 days), `unknownIssues` (Issue is names keys that aren't the user's issues). neverMatches or noEffect: fix the rule before going on. Also the `examples` (made-up changes, whether the draft matches each, and where each lands with every rule) and `impact` (how many stored changes would come into or leave Inbox once it's saved; the user decides whether saving applies to these). Nothing is saved.",
      input: {
        rule: z
          .record(z.string(), z.unknown())
          .describe('The rule, as draft_rule or get_rule returns it.'),
      },
      run: async ({ rule: raw }) => {
        const rule = normalizeRule({ ...raw, id: raw.id ?? randomUUID() });
        if (!rule) throw new Error(NOT_A_RULE);
        return ok(
          checkForModel(
            needsConnection(
              await deps.commands.run('rules.check', { rule }, null),
            ),
          ),
        );
      },
    }),
  ];
}
