import type { Ref } from 'react';
import { Popover, Switch, Text } from '../primitives';
import styles from './DisplayOptionsPresenter.module.css';

interface WeekDisplayOptionsPresenterProps {
  stacked: boolean;
  /** When stacked worklogs start, e.g. `09:00`. */
  stackFrom: string;
  popoverRef?: Ref<HTMLDivElement>;
  onStackedChange: (stacked: boolean) => void;
}

/** The Week page's Display popover. */
export function WeekDisplayOptionsPresenter({
  stacked,
  stackFrom,
  popoverRef,
  onStackedChange,
}: WeekDisplayOptionsPresenterProps) {
  return (
    <Popover label="Calendar display options" popoverRef={popoverRef}>
      <div className={styles.field}>
        <div className={styles.row}>
          <Text variant="detail">Stack worklogs</Text>
          <Switch
            label="Stack worklogs"
            checked={stacked}
            onChange={onStackedChange}
          />
        </div>
        <Text variant="meta">
          Ignore start times: each day’s worklogs follow one another from{' '}
          {stackFrom}, in the order they started.
        </Text>
      </div>
    </Popover>
  );
}
