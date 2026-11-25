// The Assistant's own rule tool (docs/rules.md › From the Assistant and MCP;
// docs/assistant.md › Rule tools). The others (`list_rules`, `get_rule`,
// `find_status`, `draft_rule`, `check_rule`) are the MCP server's,
// taken as they are with the data tools (`dataTools`). In place of MCP's
// `save_rule` the Assistant has `propose_rule`, which saves nothing: it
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

/** `propose_rule`: the rule card under the turn's answer. */
export function assistantRuleTools(deps: RuleToolDeps): McpToolDef[] {
  return [
    tool({
      name: 'propose_rule',
      // Never served over MCP: a card that waits for the user, like a draft.
      effect: 'draft',
      description:
        'Shows the user a rule card under your answer: the rule as a sentence, what check_rule warned about, and Create rule, Edit… and Dismiss. Saves nothing; only the user creates it. Call it last, once check_rule is done, with draft_rule’s rule (or a saved rule, changed, with its id: the card then saves over that rule). One card per answer: a second call replaces the first. Then say in a sentence or two what the rule does and what the check found.',
      input: {
        rule: z
          .record(z.string(), z.unknown())
          .describe('The rule, as draft_rule or get_rule returns it.'),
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
