import { useRef, useState, type MouseEvent } from 'react';
import {
  actionStatuses,
  rowStatuses,
  statusReplacement,
  type StatusReplacement,
} from '../../shared/rules/edit';
import type { ConditionBlock, Rule, StatusRef } from '../../shared/rules/model';
import { useMutation } from '../data/useMutation';
import { useDismiss } from './useDismiss';

/** What the rule form's one popover shows. */
export type RulePop =
  | { kind: 'value'; block: ConditionBlock; index: number }
  | { kind: 'group'; block: ConditionBlock; index: number }
  | { kind: 'action'; index: number };

const samePop = (a: RulePop | null, b: RulePop) =>
  !!a && a.kind === b.kind && a.index === b.index;

/**
 * The rule form's popover, one at a time across its conditions and actions:
 * where it floats, what's typed in its picker, a group's open value, and
 * "Also change it in N other rules" after a status pick, which runs as the
 * popover closes.
 */
export function useRulePopover(latest: () => Rule, rules: readonly Rule[]) {
  const replaceStatus = useMutation('ruleReplaceStatus');
  const [pop, setPop] = useState<RulePop | null>(null);
  const popRef = useRef<HTMLDivElement>(null);
  const anchorRef = useRef<HTMLElement | null>(null);
  // Where the open popover floats: under the part that opened it.
  const [popAnchor, setPopAnchor] = useState<HTMLElement | null>(null);
  const [pickerText, setPickerText] = useState('');
  const [groupValue, setGroupValue] = useState<number | null>(null);
  const [replacement, setReplacement] = useState<
    (StatusReplacement & { checked: boolean }) | null
  >(null);
  /** The statuses the open picker started with. */
  const pickerStart = useRef<StatusRef[]>([]);

  const close = () => {
    if (replacement?.checked) {
      void replaceStatus.run({
        from: replacement.from,
        to: replacement.to,
        except: latest().id,
      });
    }
    setReplacement(null);
    setPop(null);
    setGroupValue(null);
  };
  useDismiss(pop !== null, [popRef, anchorRef], (reason) => {
    close();
    if (reason === 'escape') anchorRef.current?.focus();
  });

  const open = (next: RulePop, event: MouseEvent<HTMLElement>) => {
    if (samePop(pop, next)) {
      close();
      return;
    }
    if (replacement?.checked) close();
    setReplacement(null);
    anchorRef.current = event.currentTarget;
    setPopAnchor(event.currentTarget);
    setPickerText('');
    setGroupValue(null);
    const rule = latest();
    if (next.kind === 'value') {
      pickerStart.current = rowStatuses(
        rule[next.block].conditions[next.index],
      );
    } else if (next.kind === 'action') {
      pickerStart.current = actionStatuses(rule.then[next.index]);
    }
    setPop(next);
  };

  /** After a status pick: offer "Also change it in N other rules". */
  const noteReplacement = (next: StatusRef[]) => {
    const found = statusReplacement(
      pickerStart.current,
      next,
      rules,
      latest().id,
    );
    setReplacement(found && { ...found, checked: false });
  };

  return {
    pop,
    popRef,
    floatAt: popAnchor ? { element: popAnchor } : { x: 0, y: 0 },
    open,
    pickerText,
    setPickerText,
    groupValue,
    setGroupValue,
    replacement,
    setReplacementChecked: (checked: boolean) =>
      setReplacement((now) => now && { ...now, checked }),
    noteReplacement,
  };
}
