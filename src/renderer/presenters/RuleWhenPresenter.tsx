import type { MouseEvent } from 'react';
import { DAY_NAMES } from '../../shared/calendar';
import { Chip, FragPart, FragRow, InlineInput, Text } from '../primitives';
import styles from './RuleWhenPresenter.module.css';

const DAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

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
  /** Set on a summary rule: its weekdays (0 = Sunday) and time. */
  slot: { days: number[]; at: string } | null;
  onDayToggle: (day: number) => void;
  onTimeChange: (at: string) => void;
}) {
  return (
    <div className={styles.stack}>
      <FragRow label="When it runs">
        <FragPart variant="grow" chevron expanded={open} onClick={onOpen}>
          {label}
        </FragPart>
      </FragRow>
      <Text variant="detailMuted">{description}</Text>
      {slot && (
        <span className={styles.row}>
          {DAYS.map((day, index) => (
            <span key={index} title={DAY_NAMES[index]}>
              <Chip
                selected={slot.days.includes(index)}
                onToggle={() => onDayToggle(index)}
              >
                {day}
              </Chip>
            </span>
          ))}
          <InlineInput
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
