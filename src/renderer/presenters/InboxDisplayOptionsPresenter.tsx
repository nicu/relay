import type { Ref } from 'react';
import type { InboxGrouping } from '../../shared/data/inbox';
import { Popover, Segmented, Text, type SegmentedOption } from '../primitives';
import styles from './DisplayOptionsPresenter.module.css';

const GROUPINGS: SegmentedOption<InboxGrouping>[] = [
  { value: 'type', label: 'Type' },
  { value: 'epic', label: 'Epic' },
  { value: 'none', label: 'None' },
];

/** The inbox's Display popover: grouping, and what lands in the inbox. */
export function InboxDisplayOptionsPresenter({
  grouping,
  popoverRef,
  onGroupingChange,
}: {
  grouping: InboxGrouping;
  popoverRef?: Ref<HTMLDivElement>;
  onGroupingChange: (grouping: InboxGrouping) => void;
}) {
  return (
    <Popover label="Needs me display options" popoverRef={popoverRef}>
      <div className={styles.field}>
        <Text variant="detail">Grouping</Text>
        <Segmented
          variant="labels"
          fill
          label="Grouping"
          options={GROUPINGS}
          value={grouping}
          onChange={onGroupingChange}
        />
      </div>
      <div className={styles.field}>
        <Text variant="sideHeading">What lands here</Text>
        <Text variant="meta">
          Status changes, comments and mentions, assignments and linked issue
          moves by other people on issues you’re assigned to, reported or watch;
          plus your checks: in progress with no update for 3 days, in review
          without test steps, and working days under 6h logged.
        </Text>
      </div>
    </Popover>
  );
}
