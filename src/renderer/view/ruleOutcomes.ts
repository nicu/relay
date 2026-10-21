// How a rule's verdict looks (the editor's Preview, the Test a change…
// dialog): the change, ✓ / ✗ with the condition that decided, where it lands,
// and each rule's conditions and actions. Main computes them
// (shared/rules/check.ts).

import type { RuleExample, Verdict } from '../../shared/rules/check';
import type { ActionOutcome, Level, RuleOutcome } from '../../shared/rules/run';
import type { OutcomeView } from '../presenters/RuleOutcomesPresenter';
import type { VerdictView } from '../presenters/RuleVerdictPresenter';
import { ACTION_IDENTITY } from './ruleActions';

/** Where a change lands, in words. */
export const LEVEL_TEXT: Record<Level, string> = {
  needs_me: 'Inbox',
  hidden: 'Hidden',
  clears: 'Hidden, clears Inbox',
};

/** A level's mark: the action that sets it. */
const LEVEL_ACTION = {
  needs_me: 'needs_me',
  hidden: 'hide',
  clears: 'clear',
} as const satisfies Record<Level, keyof typeof ACTION_IDENTITY>;

/** One verdict's line: an example, or the tested change. */
export function verdictView(
  verdict: Verdict | RuleExample,
  key: string,
): VerdictView {
  return {
    key,
    matched: verdict.matched,
    text: verdict.text,
    issueKey: verdict.issueKey,
    day: verdict.day,
    madeUp: 'madeUp' in verdict && verdict.madeUp,
    decidedBy: verdict.decidedBy,
    level: verdict.level && LEVEL_TEXT[verdict.level],
    levelMark: verdict.level && ACTION_IDENTITY[LEVEL_ACTION[verdict.level]],
    notifyMark: ACTION_IDENTITY.notify,
    levelRule: verdict.levelRule?.name,
    notifies: verdict.notifies,
    notes: verdict.notes,
  };
}

const STATUS_TEXT: Record<
  ActionOutcome['status'],
  { text: string; tone: OutcomeView['actions'][number]['statusTone'] }
> = {
  would_run: { text: 'would run', tone: 'muted' },
  asks_first: { text: 'asks first', tone: 'muted' },
  skipped: { text: 'skipped', tone: 'info' },
  done: { text: 'done', tone: 'ok' },
  failed: { text: 'failed', tone: 'bad' },
};

/**
 * Every rule's outcome in list order: ✓ / ✗ per condition with the value
 * seen, Stop (`stops`: the rule's option, for those that matched), and the
 * actions it would take.
 */
export function outcomeViews(
  outcomes: RuleOutcome[],
  stops: (ruleId: string) => boolean,
): OutcomeView[] {
  return outcomes.map((outcome) => {
    const count = outcome.conditions.length;
    return {
      ruleId: outcome.ruleId,
      ruleName: outcome.ruleName,
      matched: outcome.matched,
      match: !outcome.matched
        ? 'no match'
        : count > 1
          ? `all ${count} conditions`
          : 'matched',
      stop: outcome.matched && stops(outcome.ruleId),
      conditions: outcome.conditions,
      actions: outcome.actions.map((action) => {
        const status = STATUS_TEXT[action.status];
        const identity = ACTION_IDENTITY[action.do];
        return {
          icon: identity.icon,
          tone: identity.tone,
          label: action.label,
          status: status.text,
          reason: action.reason,
          statusTone: status.tone,
        };
      }),
    };
  });
}
