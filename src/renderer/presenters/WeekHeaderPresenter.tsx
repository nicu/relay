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
  /** The range switch; none on a page that steps by day only (Activity). */
  range?: CalendarRange;
  previousLabel: string;
  nextLabel: string;
  onRangeChange?: (range: CalendarRange) => void;
  onPrevious: () => void;
  onToday: () => void;
  onNext: () => void;
  /** Whether the View button applies to this range. */
  showDisplay?: boolean;
  displayOpen?: boolean;
  displayButtonRef?: Ref<HTMLButtonElement>;
  onToggleDisplay?: () => void;
  /** The Drafts menu (generate, accept or discard what the range shows). */
  onToggleDrafts?: () => void;
  draftsOpen?: boolean;
  draftsButtonRef?: Ref<HTMLButtonElement>;
}

/**
 * `Today ‹ ›  Week of 5 Oct` … `View` `Day | Week | Month`. The stepper
 * leads, so it stays put whatever the title's length; the range sits
 * right-most so it stays put when View comes and goes. The time logged
 * is the side panel's.
 */
export function WeekHeaderPresenter({
  title,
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
  onToggleDrafts,
  draftsOpen,
  draftsButtonRef,
}: WeekHeaderPresenterProps) {
  return (
    <HeaderBar
      testId="week-header"
      controls
      actions={
        <>
          {onToggleDrafts && (
            <GhostButton
              testId="week-header-drafts"
              icon="pencil"
              label="Drafts"
              popup="menu"
              pressed={draftsOpen ?? false}
              buttonRef={draftsButtonRef}
              onClick={onToggleDrafts}
            />
          )}
          {showDisplay && (
            <GhostButton
              testId="week-header-view"
              icon="sliders"
              label="View"
              popup="menu"
              pressed={displayOpen ?? false}
              buttonRef={displayButtonRef}
              onClick={onToggleDisplay}
            />
          )}
          {range && onRangeChange && (
            <Segmented
              testId="week-header-range"
              label="Range"
              options={RANGES}
              value={range}
              onChange={onRangeChange}
            />
          )}
        </>
      }
    >
      <span className={styles.stepper}>
        <GhostButton
          testId="week-header-today"
          label="Today"
          onClick={onToday}
        />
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
      <Text testId="week-title" variant="viewTitle" as="h1">
        {title}
      </Text>
    </HeaderBar>
  );
}
