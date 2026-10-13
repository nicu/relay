import { Chip, InlineInput, PickerItem, PickerList, Text } from '../primitives';
import type { TriggerType } from '../../shared/rules/model';
import styles from './RuleTriggersPresenter.module.css';

const TRIGGERS: { type: TriggerType; label: string }[] = [
  { type: 'change', label: 'On change' },
  { type: 'sync', label: 'After sync' },
  { type: 'demand', label: 'On demand' },
  { type: 'schedule', label: 'Schedule…' },
];

const DAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const DAY_NAMES = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

interface RuleTriggersPresenterProps {
  on: TriggerType[];
  onToggle: (type: TriggerType) => void;
  /** Set while Schedule is on. */
  schedule: { days: number[]; at: string } | null;
  onDayToggle: (day: number) => void;
  onTimeChange: (at: string) => void;
}

/** When a rule runs: several triggers, and a days + time picker for Schedule. */
export function RuleTriggersPresenter({
  on,
  onToggle,
  schedule,
  onDayToggle,
  onTimeChange,
}: RuleTriggersPresenterProps) {
  return (
    <>
      <PickerList label="Runs">
        {TRIGGERS.map((trigger) => (
          <PickerItem
            key={trigger.type}
            checked={on.includes(trigger.type)}
            onToggle={() => onToggle(trigger.type)}
          >
            {trigger.label}
          </PickerItem>
        ))}
      </PickerList>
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
