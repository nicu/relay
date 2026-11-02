import { useEffect, useRef, useState } from 'react';
import type { SaveImpact } from '../../shared/rules/check';
import type { Rule } from '../../shared/rules/model';
import { useMutation } from '../data/useMutation';
import { useSaveImpact } from '../data/useSaveImpact';
import { isEqual } from '../../shared/equal';

/** Rules whose latest change was saved with the question already asked. */
const answered = new Set<string>();

/**
 * The editor's Save and the "Hide changes like this" dialog's Create ask the
 * stored-changes question themselves: the Rules page's strip doesn't ask
 * again for that rule's change.
 */
export function answeredAtSave(ruleId: string) {
  answered.add(ruleId);
}

const comparable = (rule: Rule) => JSON.stringify({ ...rule, enabled: true });

/**
 * Whether the list changed by a list action (toggle, delete, reorder,
 * import, a rule added elsewhere) rather than by a save that asked.
 */
function listAction(before: Rule[], after: Rule[]): boolean {
  const old = new Map(before.map((rule) => [rule.id, rule]));
  const ids = new Set(after.map((rule) => rule.id));
  if (before.some((rule) => !ids.has(rule.id))) return true;
  const kept = after.filter((rule) => old.has(rule.id)).map((r) => r.id);
  const order = before.filter((rule) => ids.has(rule.id)).map((r) => r.id);
  if (kept.join() !== order.join()) return true;
  let acted = false;
  for (const rule of after) {
    const was = old.get(rule.id);
    if (was && was.enabled !== rule.enabled) acted = true;
    if (was && comparable(was) === comparable(rule)) continue;
    if (!answered.delete(rule.id)) acted = true;
  }
  return acted;
}

/**
 * The Rules page's footer strip (docs/rules.md › Saving: stored changes):
 * list actions apply to new changes only, so after one the strip asks what
 * re-deciding the stored changes would move, until it's answered (Apply,
 * Dismiss) or another change replaces it. Null when there's nothing to ask.
 */
export function useRulesListQuestion(rules: Rule[] | undefined): {
  impact: SaveImpact;
  apply: () => void;
  dismiss: () => void;
} | null {
  const resort = useMutation('rulesResort');
  const [asking, setAsking] = useState(false);
  const last = useRef<Rule[] | null>(null);
  useEffect(() => {
    if (!rules) return;
    const before = last.current;
    // A refresh with the same rules (match counts) changes nothing.
    if (before && isEqual(before, rules)) return;
    last.current = rules;
    // The first list is where the page starts, not a change.
    if (before) setAsking(listAction(before, rules));
  }, [rules]);
  const impact = useSaveImpact(asking ? undefined : null);
  if (!asking || !impact) return null;
  return {
    impact,
    apply: () => {
      setAsking(false);
      void resort.run({});
    },
    dismiss: () => setAsking(false),
  };
}
