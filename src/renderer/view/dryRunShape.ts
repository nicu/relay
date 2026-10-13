// How dry run items look: why each is there, what each rule would do, and
// the JSON tab. Which rule matched and what applies is in shared/rules/preview.

import type { InboxItem } from '../../shared/data/inbox';
import { outcomesOf, type PreviewItem } from '../../shared/rules/preview';
import type { ActionOutcome } from '../../shared/rules/run';
import type { OutcomeView } from '../presenters/DryRunOutcomesPresenter';
import { itemRow } from './inboxShape';
import { ACTION_IDENTITY } from './ruleActions';

/** Why it's here, short: "Testing - Dev → Construction", "assigned to you". */
export function whyText(item: InboxItem, now: number) {
  const headline = item.headline;
  if (
    !item.ask &&
    headline?.type === 'status' &&
    headline.from &&
    headline.to
  ) {
    return `${headline.from} → ${headline.to}`;
  }
  return itemRow(item, now).text;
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

/** The detail's "Why it matched" and "What it would do", per rule. */
export function outcomeViews(preview: PreviewItem): OutcomeView[] {
  return outcomesOf(preview).map((outcome) => {
    const count = outcome.conditions.length;
    return {
      ruleId: outcome.ruleId,
      ruleName: outcome.ruleName,
      match: !outcome.matched
        ? 'No longer matches'
        : count > 1
          ? `all ${count} conditions`
          : undefined,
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

/** The JSON tab: the item's change and the engine's outcomes for it. */
export function itemJson(preview: PreviewItem) {
  return JSON.stringify(
    {
      id: preview.item.id,
      issue: preview.item.issue?.key,
      change: preview.change,
      outcomes: preview.outcomes,
    },
    null,
    2,
  );
}
