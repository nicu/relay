import type { RuleEntry } from '../../shared/data/rules';
import type { Rule } from '../../shared/rules/model';
import { warningKey, warningText, warningTone } from '../../shared/rules/text';
import { useRuleCheck } from '../data/useRuleCheck';
import { runCommand } from '../hooks/useCommands';
import { RuleHeadsUpPresenter } from '../presenters/RuleHeadsUpPresenter';
import type { HeadsUpView } from '../view-models/ruleHeadsUp';

/**
 * The editor's Heads-up (docs/rules.md › Heads-up) for `draft` in its place
 * in the list: a saved rule's edits in its own, a new rule at the top.
 */
export function RuleHeadsUpContainer({
  draft,
  all,
  onStopOthers,
}: {
  draft: Rule;
  all: RuleEntry[];
  /** Turns on Stop other rules on the draft (the one-click fix). */
  onStopOthers: () => void;
}) {
  const replaces = all.some((entry) => entry.rule.id === draft.id)
    ? draft.id
    : undefined;
  const check = useRuleCheck(draft, replaces);

  const items = (check.data?.warnings ?? []).map((warning): HeadsUpView => {
    const fix =
      warning.kind === 'noEffect' && !warning.above
        ? { label: 'Turn on stop', onClick: onStopOthers }
        : undefined;
    const open =
      'rule' in warning
        ? {
            label: 'Open rule',
            onClick: () =>
              void runCommand('automation.edit', {
                kind: 'rule',
                id: warning.rule.id,
              }),
          }
        : undefined;
    return {
      key: warningKey(warning),
      tone: warningTone(warning),
      text: warningText(warning),
      ...((fix ?? open) ? { action: fix ?? open } : {}),
    };
  });

  return <RuleHeadsUpPresenter items={items} />;
}
