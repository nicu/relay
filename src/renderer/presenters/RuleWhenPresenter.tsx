import type { MouseEvent } from 'react';
import { Chip, FragPart, FragRow, InlineInput, Text } from '../primitives';
import type { WhenDayView } from '../view-models/ruleForm';
import styles from './RuleWhenPresenter.module.css';

/**
 * `When something changes ⌄` (the menu of the four kinds), what it means,
 * and for a summary its days and time.
 */
export function RuleWhenPresenter({
  label,
  description,
  open,
  onOpen,
  slot,
  onDayToggle,
  onTimeChange,
}: {
  label: string;
  description: string;
  open: boolean;
  onOpen: (event: MouseEvent<HTMLElement>) => void;
  /** Set on a summary rule: every weekday's chip and its time. */
  slot: { days: WhenDayView[]; at: string } | null;
  onDayToggle: (day: number) => void;
  onTimeChange: (at: string) => void;
}) {
  return (
    <div className={styles.stack}>
      <FragRow testId="rule-when" label="When it runs">
        <FragPart
          testId="rule-when-kind"
          variant="grow"
          chevron
          expanded={open}
          onClick={onOpen}
        >
          {label}
        </FragPart>
      </FragRow>
      <Text testId="rule-when-description" variant="detailMuted">
        {description}
      </Text>
      {slot && (
        <span className={styles.row}>
          {slot.days.map(({ day, letter, name, selected }) => (
            <span key={day} title={name}>
              <Chip
                on={selected}
                pressed={selected}
                onClick={() => onDayToggle(day)}
                testId={{ id: 'rule-when-day', 'data-day': day }}
              >
                {letter}
              </Chip>
            </span>
          ))}
          <InlineInput
            testId="rule-when-time"
            label="Time"
            type="time"
            value={slot.at}
            onChange={onTimeChange}
          />
        </span>
      )}
    </div>
  );
}
