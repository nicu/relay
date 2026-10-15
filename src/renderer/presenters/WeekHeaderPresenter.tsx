import type { Ref } from 'react';
import type { CalendarRange } from '../../shared/calendar';
import {
  GhostButton,
  HeaderBar,
  Segmented,
  Text,
  ToolButton,
  type SegmentedOption,
} from '../primitives';
import styles from './WeekHeaderPresenter.module.css';

const RANGES: SegmentedOption<CalendarRange>[] = [
  { value: 'day', label: 'Day' },
  { value: 'week', label: 'Week' },
  { value: 'month', label: 'Month' },
];

interface WeekHeaderPresenterProps {
  title: string;
  logged: string;
  range: CalendarRange;
  previousLabel: string;
  nextLabel: string;
  onRangeChange: (range: CalendarRange) => void;
  onPrevious: () => void;
  onToday: () => void;
  onNext: () => void;
  /** Whether the Display button applies to this range. */
  showDisplay: boolean;
  displayOpen: boolean;
  displayButtonRef?: Ref<HTMLButtonElement>;
  onToggleDisplay: () => void;
}

/**
 * `Week of 5 Oct  25h 20m logged  ‹ Today ›` … `Display` `Day | Week`. The
 * range sits right-most so it stays put when Display comes and goes.
 */
export function WeekHeaderPresenter({
  title,
  logged,
  range,
  previousLabel,
  nextLabel,
  onRangeChange,
  onPrevious,
  onToday,
  onNext,
  showDisplay,
  displayOpen,
  displayButtonRef,
  onToggleDisplay,
}: WeekHeaderPresenterProps) {
  return (
    <HeaderBar
      controls
      actions={
        <>
          {showDisplay && (
            <GhostButton
              icon="sliders"
              label="Display"
              popup="dialog"
              pressed={displayOpen}
              buttonRef={displayButtonRef}
              onClick={onToggleDisplay}
            />
          )}
          <Segmented
            variant="labels"
            label="Range"
            options={RANGES}
            value={range}
            onChange={onRangeChange}
          />
        </>
      }
    >
      <Text variant="viewTitle" as="h1">
        {title}
      </Text>
      <Text variant="total">{logged} logged</Text>
      <span className={styles.stepper}>
        <ToolButton icon="back" label={previousLabel} onClick={onPrevious} />
        <GhostButton label="Today" onClick={onToday} />
        <ToolButton icon="forward" label={nextLabel} onClick={onNext} />
      </span>
    </HeaderBar>
  );
}
