// The rule tools' commands (docs/rules.md › From the Assistant and MCP,
// Heads-up): find a spoken status, draft a rule from a description, and
// check a draft against the saved rules (the editor's Heads-up too). The
// pure parts are in shared/rules/agent.ts and warnings.ts; the stored-changes
// count comes from `rules.saveImpact`, run by id.

import { findStatuses, ruleFromSpec } from '../../shared/rules/agent';
import { normalizeRule } from '../../shared/rules/normalize';
import { isMailRule, isMessageRule, type Rule } from '../../shared/rules/model';
import type { CommandBus } from '../core/commands';
import type { RulesRepository } from '../db/rules';
import type { StatusRepository } from '../db/statuses';
import type { RuleExamination } from './service';
import { ruleWarnings } from './warnings';

export function handleRuleAgent(
  commands: CommandBus,
  deps: {
    rules: RulesRepository;
    statuses: StatusRepository;
    /** The draft in its place (`replaces` the saved rule it edits); null when not connected. */
    examine: (draft: Rule, replaces?: string) => RuleExamination | null;
  },
) {
  const { rules, statuses } = deps;
  const find = (query: string, project?: string) =>
    findStatuses(statuses.all(), query, project);

  commands.handle('rules.findStatus', ({ query, project }) => {
    if (!query?.trim()) throw new Error('Give a status name to look for.');
    return find(query, project);
  });

  commands.handle('rules.draft', ({ spec }) => ruleFromSpec(spec, find));

  commands.handle('rules.check', async ({ rule: raw, replaces: given }) => {
    const draft = normalizeRule(raw);
    if (!draft) throw new Error("That isn't a rule.");
    // An intake rule decides which mail is read, not Jira's changes: its
    // dry run is the Preview (query `mailIntakePreview`), not a heads-up.
    // A message rule looks at mail too: none of Jira's changes to weigh.
    if (isMailRule(draft) || isMessageRule(draft)) {
      return {
        warnings: [],
        examples: [],
        impact: { comesIn: 0, leaves: 0, comesInKeys: [], leavesKeys: [] },
      };
    }
    const saved = rules.list();
    const replaces =
      given && saved.some((r) => r.id === given)
        ? given
        : saved.some((r) => r.id === draft.id)
          ? draft.id
          : undefined;
    const placed = replaces ? { ...draft, id: replaces } : draft;
    const others = saved.filter((r) => r.id !== placed.id);
    const examination = deps.examine(placed, replaces);
    const warnings = ruleWarnings({ draft: placed, others, examination });

    const list = replaces
      ? saved.map((r) => (r.id === placed.id ? placed : r))
      : [placed, ...saved];
    const impact = await commands.run(
      'rules.saveImpact',
      { rules: list },
      null,
    );

    return {
      warnings,
      examples: examination?.examples ?? [],
      impact: impact ?? {
        comesIn: 0,
        leaves: 0,
        comesInKeys: [],
        leavesKeys: [],
      },
    };
  });
}
