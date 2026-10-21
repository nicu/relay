import { useEffect, useState } from 'react';
import type { RuleEntry } from '../../shared/data/rules';
import type { RuleWarning } from '../../shared/rules/check';
import type { Rule } from '../../shared/rules/model';
import { warningText, warningTone } from '../../shared/rules/text';
import { useRuleCheck } from '../data/useRuleCheck';
import { runCommand, useCommandHandler } from '../hooks/useCommands';
import {
  RuleHeadsUpPresenter,
  type HeadsUpView,
} from '../presenters/RuleHeadsUpPresenter';
import { RuleTestContainer } from './RuleTestContainer';

// The editors mounted in this window, newest last: `rules.test` opens the
// newest one's dialog (Rule from an event's over the Rules page's editor).
const mounted: symbol[] = [];

/** A warning's key, stable while the draft is edited. */
const keyOf = (warning: RuleWarning) =>
  'rule' in warning ? `${warning.kind}:${warning.rule.id}` : warning.kind;

/**
 * The editor's Heads-up (docs/rules.md › Heads-up) for `draft` in its place
 * in the list: a saved rule's edits in its own, a new rule at the top. It
 * also handles `rules.test`, the Test a change… dialog with this draft.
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

  const [testing, setTesting] = useState(false);
  const [self] = useState(() => Symbol('rule editor'));
  useEffect(() => {
    mounted.push(self);
    return () => {
      mounted.splice(mounted.indexOf(self), 1);
    };
  }, [self]);
  useCommandHandler('rules.test', () => {
    if (mounted.at(-1) === self) setTesting(true);
  });

  const items = (check.data?.warnings ?? []).map((warning): HeadsUpView => {
    const fix =
      warning.kind === 'noEffect' && !warning.above
        ? { label: 'Turn on Stop', onClick: onStopOthers }
        : undefined;
    const open =
      'rule' in warning
        ? {
            label: 'Open rule',
            onClick: () =>
              void runCommand('rules.edit', { id: warning.rule.id }),
          }
        : undefined;
    return {
      key: keyOf(warning),
      tone: warningTone(warning),
      text: warningText(warning),
      ...((fix ?? open) ? { action: fix ?? open } : {}),
    };
  });

  return (
    <>
      <RuleHeadsUpPresenter items={items} />
      {testing && (
        <RuleTestContainer
          draft={draft}
          replaces={replaces}
          all={all}
          examples={check.data?.examples ?? []}
          onClose={() => setTesting(false)}
        />
      )}
    </>
  );
}
