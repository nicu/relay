import { useState, type MouseEvent } from 'react';
import { switchWhen } from '../../shared/rules/factory';
import {
  isClockText,
  toggledDay,
  whenSwitch,
  withSlot,
} from '../../shared/rules/edit';
import type { WhenKind } from '../../shared/rules/model';
import { menuAnchor, useContextMenu } from './useContextMenu';
import type { RuleEdit } from './useRuleConditions';
import { whenEntries } from '../view-models/ruleMenus';

/**
 * A rule's When: the menu of its kinds and a summary's days and time.
 * Switching kind is deliberate: what the new kind can't keep is named and
 * confirmed first (docs/rules.md › UI: Rules).
 */
export function useRuleWhen({ latest, edit }: RuleEdit) {
  const openMenu = useContextMenu();
  const [switching, setSwitching] = useState<{
    kind: WhenKind;
    drops: string[];
  } | null>(null);

  const switchTo = (kind: WhenKind) => {
    const { apply, confirm } = whenSwitch(latest(), kind);
    if (confirm) setSwitching({ kind, drops: confirm });
    else if (apply) edit(() => apply);
  };

  return {
    switching,
    openMenu: (event: MouseEvent<HTMLElement>) =>
      void openMenu(
        whenEntries(latest().when.kind, switchTo),
        menuAnchor(event.currentTarget),
      ),
    toggleDay: (day: number) => {
      const { when } = latest();
      if (when.kind !== 'summary') return;
      edit((rule) => withSlot(rule, { days: toggledDay(when.days, day) }));
    },
    setTime: (at: string) => {
      if (isClockText(at)) edit((rule) => withSlot(rule, { at }));
    },
    confirmSwitch: () => {
      if (!switching) return;
      edit((rule) => switchWhen(rule, switching.kind).rule);
      setSwitching(null);
    },
    cancelSwitch: () => setSwitching(null),
  };
}
