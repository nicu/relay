import type { Ref } from 'react';
import {
  GhostButton,
  HeaderBar,
  Segmented,
  Text,
  type SegmentedOption,
} from '../primitives';

export type RulesFilter = 'all' | 'needs_me' | 'hide' | 'act';

export const RULES_FILTERS: SegmentedOption<RulesFilter>[] = [
  { value: 'all', label: 'All' },
  { value: 'needs_me', label: 'Inbox' },
  { value: 'hide', label: 'Hide' },
  { value: 'act', label: 'Act for me' },
];

interface RulesHeaderPresenterProps {
  count: number;
  filter: RulesFilter;
  onFilterChange: (filter: RulesFilter) => void;
  onNewRule: () => void;
  newRuleShortcut?: string;
  /** The Rules menu: apply to existing events, import, export. */
  rulesOpen: boolean;
  rulesButtonRef: Ref<HTMLButtonElement>;
  onOpenRules: () => void;
}

/** `Flow 12` … `+ New rule` `Rules` `All | Inbox | Hide | Act for me`. */
export function RulesHeaderPresenter({
  count,
  filter,
  onFilterChange,
  onNewRule,
  newRuleShortcut,
  rulesOpen,
  rulesButtonRef,
  onOpenRules,
}: RulesHeaderPresenterProps) {
  return (
    <HeaderBar
      controls
      actions={
        <>
          <GhostButton
            icon="plus"
            label="New rule"
            shortcut={newRuleShortcut}
            onClick={onNewRule}
          />
          <GhostButton
            icon="sliders"
            label="Rules"
            popup="menu"
            pressed={rulesOpen}
            buttonRef={rulesButtonRef}
            onClick={onOpenRules}
          />
          <Segmented
            label="Show rules"
            options={RULES_FILTERS}
            value={filter}
            onChange={onFilterChange}
          />
        </>
      }
    >
      <Text variant="viewTitle" as="h1">
        Flow
      </Text>
      <Text variant="count">{count}</Text>
    </HeaderBar>
  );
}
