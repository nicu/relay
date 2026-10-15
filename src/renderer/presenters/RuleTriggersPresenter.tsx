import type { ReactNode } from 'react';
import { Chip, InlineInput, Text } from '../primitives';
import { DAY_NAMES } from '../../shared/calendar';
import styles from './RuleTriggersPresenter.module.css';

const DAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

interface RuleTriggersPresenterProps {
  /** The triggers to tick (a `PickerListContainer`). */
  list: ReactNode;
  /** Set while Schedule is on. */
  schedule: { days: number[]; at: string } | null;
  onDayToggle: (day: number) => void;
  onTimeChange: (at: string) => void;
}

/** When a rule runs: several triggers, and a days + time picker for Schedule. */
export function RuleTriggersPresenter({
  list,
  schedule,
  onDayToggle,
  onTimeChange,
}: RuleTriggersPresenterProps) {
  return (
    <>
      {list}
      {schedule && (
        <span className={styles.field}>
          <Text variant="sideHeading">Schedule</Text>
          <span className={styles.row}>
            {DAYS.map((day, index) => (
              <span key={index} title={DAY_NAMES[index]}>
                <Chip
                  selected={schedule.days.includes(index)}
                  onToggle={() => onDayToggle(index)}
                >
                  {day}
                </Chip>
              </span>
            ))}
          </span>
          <InlineInput
            label="Time"
            type="time"
            value={schedule.at}
            onChange={onTimeChange}
          />
        </span>
      )}
    </>
  );
}
