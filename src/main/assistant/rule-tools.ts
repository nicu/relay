// The Assistant's own rule tool (docs/rules.md › From the Assistant and MCP;
// docs/assistant.md › Rule tools). The others (`rules_list`, `rules_get`,
// `rules_find_status`, `rules_draft`, `rules_check`) are the MCP server's,
// taken as they are with the data tools (`dataTools`). In place of MCP's
// `rules_save` the Assistant has `rules_propose`, which saves nothing: it
// puts a rule card on the turn's answer for the user to create, edit or
// dismiss.

import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import type { MessageRule } from '../../shared/conversations';
import type { RuleCheck } from '../../shared/rules/check';
import type { Rule } from '../../shared/rules/model';
import { normalizeRule } from '../../shared/rules/normalize';
import { ruleSentence } from '../../shared/rules/text';
import type { CommandBus } from '../core/commands';
import type { Queries } from '../data/queries';
import { NOT_A_RULE } from '../mcp/tools/rule-helpers';
import { ok, tool } from '../mcp/tools/shared';
import type { McpToolDef } from '../mcp/types';

export interface RuleToolDeps {
  commands: Pick<CommandBus, 'run'>;
  queries: Pick<Queries, 'rules'>;
  /** Puts the card on the running turn's answer (the last one wins). */
  propose: (proposal: MessageRule) => void;
}

/** A rule as one line: "When the change is Status change … → Inbox". */
export const sentenceOf = (rule: Rule) =>
  ruleSentence(rule)
    .map((token) => token.text)
    .join(' ');

/** `rules_propose`: the rule card under the turn's answer. */
export function assistantRuleTools(deps: RuleToolDeps): McpToolDef[] {
  return [
    tool({
      name: 'rules_propose',
      description:
        'Shows the user a rule card under your answer: the rule as a sentence, what rules_check warned about, and Create rule, Edit… and Dismiss. Saves nothing; only the user creates it. Call it last, once rules_check is done, with rules_draft’s rule (or a saved rule, changed, with its id: the card then saves over that rule). One card per answer: a second call replaces the first. Then say in a sentence or two what the rule does and what the check found.',
      input: {
        rule: z
          .record(z.string(), z.unknown())
          .describe('The rule, as rules_draft or rules_get returns it.'),
      },
      run: async ({ rule: raw }) => {
        const rule = normalizeRule({ ...raw, id: raw.id ?? randomUUID() });
        if (!rule) throw new Error(NOT_A_RULE);
        const saved = deps.queries
          .rules({})
          .data.rules.find((entry) => entry.rule.id === rule.id)?.rule;
        let check: RuleCheck | undefined;
        try {
          check =
            (await deps.commands.run('rules.check', { rule }, null)) ??
            undefined;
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
}
