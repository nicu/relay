import type { Ref } from 'react';
import {
  GhostButton,
  HeaderBar,
  Segmented,
  Text,
  type SegmentedOption,
} from '../primitives';
import styles from './RulesHeaderPresenter.module.css';

export type RulesFilter = 'all' | 'needs_me' | 'hide' | 'act';

const FILTERS: SegmentedOption<RulesFilter>[] = [
  { value: 'all', label: 'All' },
  { value: 'needs_me', label: 'Needs me' },
  { value: 'hide', label: 'Hide' },
  { value: 'act', label: 'Act for me' },
];

interface RulesHeaderPresenterProps {
  count: number;
  filter: RulesFilter;
  onFilterChange: (filter: RulesFilter) => void;
  onNewRule: () => void;
  moreOpen: boolean;
  moreButtonRef: Ref<HTMLButtonElement>;
  onOpenMore: () => void;
}

/** `Flow 12` … `+ New rule` `⋯` `All | Needs me | Hide | Act for me`. */
export function RulesHeaderPresenter({
  count,
  filter,
  onFilterChange,
  onNewRule,
  moreOpen,
  moreButtonRef,
  onOpenMore,
}: RulesHeaderPresenterProps) {
  return (
    <HeaderBar>
      <Text variant="viewTitle" as="h1">
        Flow
      </Text>
      <Text variant="count">{count}</Text>
      <span className={styles.actions}>
        <GhostButton icon="plus" label="New rule" onClick={onNewRule} />
        <GhostButton
          icon="more"
          label="Import and export"
          iconOnly
          popup="menu"
          pressed={moreOpen}
          buttonRef={moreButtonRef}
          onClick={onOpenMore}
        />
        <Segmented
          variant="labels"
          label="Show rules"
          options={FILTERS}
          value={filter}
          onChange={onFilterChange}
        />
      </span>
    </HeaderBar>
  );
}
