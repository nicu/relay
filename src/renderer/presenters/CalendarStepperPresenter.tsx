import type { CalendarRange } from '../../shared/calendar';
import {
  GhostButton,
  Segmented,
  ToolButton,
  type SegmentedOption,
} from '../primitives';
import styles from './CalendarStepperPresenter.module.css';

const RANGES: SegmentedOption<CalendarRange>[] = [
  { value: 'day', label: 'Day' },
  { value: 'week', label: 'Week' },
  { value: 'month', label: 'Month' },
];

export interface CalendarStepperProps {
  previousLabel: string;
  nextLabel: string;
  onPrevious: () => void;
  onToday: () => void;
  onNext: () => void;
}

/**
 * `Today ‹ ›`: a calendar's stepper (the Timesheet's, an issue calendar's),
 * the same buttons wherever a calendar steps by day, week or month.
 */
export function CalendarStepperPresenter({
  previousLabel,
  nextLabel,
  onPrevious,
  onToday,
  onNext,
}: CalendarStepperProps) {
  return (
    <span className={styles.stepper}>
      <GhostButton testId="week-header-today" label="Today" onClick={onToday} />
      <ToolButton
        testId="week-header-previous"
        icon="back"
        label={previousLabel}
        onClick={onPrevious}
      />
      <ToolButton
        testId="week-header-next"
        icon="forward"
        label={nextLabel}
        onClick={onNext}
      />
    </span>
  );
}

/**
 * `Day | Week | Month`: a calendar's range, the same switch on every
 * calendar; `ranges`, those it offers (a calendar of releases: no Day).
 */
export function CalendarRangePresenter({
  range,
  ranges,
  onChange,
}: {
  range: CalendarRange;
  ranges?: readonly CalendarRange[];
  onChange: (range: CalendarRange) => void;
}) {
  return (
    <Segmented
      testId="week-header-range"
      label="Range"
      options={
        ranges ? RANGES.filter((one) => ranges.includes(one.value)) : RANGES
      }
      value={range}
      onChange={onChange}
    />
  );
}
