// Message rules (docs/plans/email.md › Rules and Inbox): which analysed
// mail reaches Inbox. One pure pass over a message, in list order, as a
// change rule's over an event: Inbox if any matching rule says so, else
// hidden; Notify and Propose of every matching rule; Stop other rules ends
// the pass. Decided once, when the message is analysed; Inbox puts its
// thread there.

import {
  isMessageRule,
  type ProposeAction,
  type Rule,
} from '../../shared/rules/model';
import type { ConditionTrace } from '../../shared/rules/run';
import {
  fillPlaceholders,
  type PlaceholderName,
} from '../../shared/rules/text';
import { evaluate, type EvalContext } from './evaluate';
import type { MessageFacts } from './facts';

export interface MessageDecision {
  level: 'needs_me' | 'hidden';
  /** The rules that sent it to Inbox, else the ones that matched. */
  ruleIds: string[];
  /** Each matching rule's Notify, filled. */
  notify: { ruleId: string; title: string; body?: string }[];
  /** Each matching rule's Propose, in order (`index`: its place in Then). */
  propose: { ruleId: string; action: ProposeAction; index: number }[];
}

/** The message rules that run: enabled, without a problem, in list order. */
export const messageRules = (rules: Rule[]) =>
  rules.filter((rule) => isMessageRule(rule) && rule.enabled && !rule.problem);

/**
 * Every message rule over one analysed message, until one stops. `rules`
 * are already `messageRules`; `values` fill `{from}` and `{subject}`.
 */
export function decideMessage(
  rules: Rule[],
  message: MessageFacts,
  ctx: EvalContext,
  values: Partial<Record<PlaceholderName, string>>,
  onMatch?: (rule: Rule, trace: ConditionTrace[]) => void,
): MessageDecision {
  const needs: string[] = [];
  const matched: string[] = [];
  const notify: MessageDecision['notify'] = [];
  const propose: MessageDecision['propose'] = [];
  for (const rule of rules) {
    const { matched: hit, trace } = evaluate(
      rule,
      { kind: 'message', message },
      ctx,
    );
    if (!hit) continue;
    onMatch?.(rule, trace);
    matched.push(rule.id);
    for (const [index, action] of rule.then.entries()) {
      if (action.do === 'propose') {
        propose.push({ ruleId: rule.id, action, index });
      }
      if (action.do === 'needs_me') needs.push(rule.id);
      if (action.do === 'notify') {
        notify.push({
          ruleId: rule.id,
          title:
            fillPlaceholders(action.title, values).trim() ||
            `${values.from ?? ''}: ${values.subject ?? ''}`,
          ...(action.body
            ? { body: fillPlaceholders(action.body, values) }
            : {}),
        });
      }
    }
    if (rule.options.stopOnMatch) break;
  }
  return needs.length > 0
    ? { level: 'needs_me', ruleIds: [...new Set(needs)], notify, propose }
    : { level: 'hidden', ruleIds: matched, notify, propose };
}
