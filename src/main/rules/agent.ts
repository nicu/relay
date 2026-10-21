// The rule tools' commands (docs/rules.md › From the Assistant and MCP):
// find a spoken status, draft a rule from a description, and check a draft
// against the saved rules. The pure parts are in shared/rules/agent.ts; the
// examples and the stored-changes count come from `rules.previewRule` and
// `rules.saveImpact`, run by id.

import {
  addedActions,
  conditionsWithin,
  findStatuses,
  ruleFromSpec,
  ruleIssueKeys,
  ruleLevel,
  sameActions,
  sameConditions,
} from '../../shared/rules/agent';
import type { RuleCheck, RuleExample } from '../../shared/rules/check';
import { normalizeRule } from '../../shared/rules/normalize';
import type { Rule } from '../../shared/rules/model';
import { ACTION_LABELS } from '../../shared/rules/text';
import type { CommandBus } from '../core/commands';
import type { RulesRepository } from '../db/rules';
import type { StatusRepository } from '../db/statuses';

const ref = (rule: Rule) => ({ id: rule.id, name: rule.name });

/** Stops the rules below it (an option or a Stop action). */
const stops = (rule: Rule) =>
  rule.options.stopOnMatch || rule.then.some((a) => a.do === 'stop');

export function handleRuleAgent(
  commands: CommandBus,
  deps: { rules: RulesRepository; statuses: StatusRepository },
) {
  const { rules, statuses } = deps;
  const find = (query: string, project?: string) =>
    findStatuses(statuses.all(), query, project);

  commands.handle('rules.findStatus', ({ query, project }) => {
    if (!query?.trim()) throw new Error('Give a status name to look for.');
    return find(query, project);
  });

  commands.handle('rules.draft', ({ spec }) => ruleFromSpec(spec, find));

  commands.handle('rules.check', async ({ rule: raw }) => {
    const draft = normalizeRule(raw);
    if (!draft) throw new Error("That isn't a rule.");
    const saved = rules.list();
    const replaces = saved.some((r) => r.id === draft.id)
      ? draft.id
      : undefined;
    const others = saved.filter((r) => r.id !== draft.id);
    const running = others.filter((r) => r.enabled && !r.problem);

    const preview = await commands.run(
      'rules.previewRule',
      { draft, ...(replaces ? { replaces } : {}) },
      null,
    );
    const examples: RuleExample[] = preview?.examples ?? [];
    const matchedBy = (example: RuleExample, id: string) =>
      example.outcomes.some((o) => o.ruleId === id && o.matched);
    const draftMatches = examples.filter((e) => e.matched);

    // Duplicates: the same actions, matching the same changes. The draft's
    // examples show where the saved rule differs on the draft's conditions;
    // its own conditions must all be the draft's, or its examples (each one
    // flipping one of them) would differ.
    const duplicates: RuleCheck['duplicates'] = [];
    for (const other of running) {
      if (!sameActions(draft, other)) continue;
      const same =
        sameConditions(draft, other) ||
        (examples.length > 0 &&
          conditionsWithin(other, draft) &&
          examples.every((e) => matchedBy(e, other.id) === e.matched));
      if (same) duplicates.push(ref(other));
    }

    // Extends: a rule for specific issues, the same but for its keys.
    const extendsRules: RuleCheck['extends'] = [];
    const keys = ruleIssueKeys(draft);
    if (keys.length > 0) {
      for (const other of others) {
        const theirs = ruleIssueKeys(other);
        if (theirs.length === 0) continue;
        if (!sameConditions(draft, other, true) || !sameActions(draft, other))
          continue;
        const missing = keys.filter((k) => !theirs.includes(k));
        if (missing.length > 0) {
          extendsRules.push({ ...ref(other), issues: missing });
        } else if (!duplicates.some((d) => d.id === other.id)) {
          duplicates.push(ref(other));
        }
      }
    }

    // Covered: a saved rule already gives every change the draft matches
    // the draft's level; the draft would only add its other actions.
    const level = ruleLevel(draft);
    const covered: RuleCheck['covered'] = [];
    if (level && draftMatches.length > 0) {
      for (const other of running) {
        if (duplicates.some((d) => d.id === other.id)) continue;
        if (extendsRules.some((d) => d.id === other.id)) continue;
        if (ruleLevel(other) !== level) continue;
        if (!draftMatches.every((e) => matchedBy(e, other.id))) continue;
        covered.push({
          ...ref(other),
          adds: addedActions(draft, other).map((kind) => ACTION_LABELS[kind]),
        });
      }
    }

    // Blocked: a rule above the draft that hides or clears with Stop matched
    // a change the draft would match, so the draft never sees it.
    const blocked: RuleCheck['blocked'] = [];
    const byId = new Map(others.map((r) => [r.id, r]));
    for (const example of examples) {
      if (example.kind !== 'match') continue;
      for (const outcome of example.outcomes) {
        if (outcome.ruleId === draft.id) break;
        const other = byId.get(outcome.ruleId);
        if (!other || !outcome.matched || !stops(other)) continue;
        const otherLevel = ruleLevel(other);
        if (otherLevel !== 'hidden' && otherLevel !== 'clears') continue;
        if (!blocked.some((b) => b.id === other.id)) blocked.push(ref(other));
      }
    }

    const list = replaces
      ? saved.map((r) => (r.id === draft.id ? draft : r))
      : [draft, ...saved];
    const impact = await commands.run(
      'rules.saveImpact',
      { rules: list },
      null,
    );

    return {
      duplicates,
      covered,
      extends: extendsRules,
      blocked,
      examples,
      impact: impact ?? {
        comesIn: 0,
        leaves: 0,
        comesInKeys: [],
        leavesKeys: [],
      },
    };
  });
}
