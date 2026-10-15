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
  { value: 'needs_me', label: 'Needs me' },
  { value: 'hide', label: 'Hide' },
  { value: 'act', label: 'Act for me' },
];

interface RulesHeaderPresenterProps {
  count: number;
  filter: RulesFilter;
  onFilterChange: (filter: RulesFilter) => void;
  /** Narrow list: New rule shows only its icon and the filter is a menu. */
  compact: boolean;
  filterOpen: boolean;
  filterButtonRef: Ref<HTMLButtonElement>;
  onOpenFilter: () => void;
  onNewRule: () => void;
  moreOpen: boolean;
  moreButtonRef: Ref<HTMLButtonElement>;
  onOpenMore: () => void;
}

/**
 * `Flow 12` … `+ New rule` `⋯` `All | Needs me | Hide | Act for me`; when
 * compact, `Flow 12` … `+` `⋯` `⚙ All`.
 */
export function RulesHeaderPresenter({
  count,
  filter,
  onFilterChange,
  compact,
  filterOpen,
  filterButtonRef,
  onOpenFilter,
  onNewRule,
  moreOpen,
  moreButtonRef,
  onOpenMore,
}: RulesHeaderPresenterProps) {
  return (
    <HeaderBar
      controls
      actions={
        <>
          <GhostButton
            icon="plus"
            label="New rule"
            iconOnly={compact}
            onClick={onNewRule}
          />
          <GhostButton
            icon="more"
            label="Import and export"
            iconOnly
            popup="menu"
            pressed={moreOpen}
            buttonRef={moreButtonRef}
            onClick={onOpenMore}
          />
          {compact ? (
            <GhostButton
              icon="sliders"
              label={
                RULES_FILTERS.find((option) => option.value === filter)
                  ?.label ?? 'All'
              }
              popup="menu"
              pressed={filterOpen}
              buttonRef={filterButtonRef}
              onClick={onOpenFilter}
            />
          ) : (
            <Segmented
              variant="labels"
              label="Show rules"
              options={RULES_FILTERS}
              value={filter}
              onChange={onFilterChange}
            />
          )}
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
