import type { ReactNode } from 'react';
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
 * `Today ‹ Sat, Dec 5 ›`: a calendar's stepper (the Timesheet's, Activity's,
 * an issue calendar's), its chevrons around what it shows (`children`), so
 * they read as stepping it and not as the window's history; the same
 * wherever a calendar steps by day, week or month.
 */
export function CalendarStepperPresenter({
  previousLabel,
  nextLabel,
  onPrevious,
  onToday,
  onNext,
  children,
}: CalendarStepperProps & { children: ReactNode }) {
  return (
    <span className={styles.stepper}>
      <GhostButton testId="week-header-today" label="Today" onClick={onToday} />
      <span className={styles.step}>
        <ToolButton
          testId="week-header-previous"
          icon="back"
          label={previousLabel}
          onClick={onPrevious}
        />
        {children}
        <ToolButton
          testId="week-header-next"
          icon="forward"
          label={nextLabel}
          onClick={onNext}
        />
      </span>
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
