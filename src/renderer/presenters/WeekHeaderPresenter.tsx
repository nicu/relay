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
  /** Generate Drafts, where the range is a month. */
  onGenerate?: () => void;
  generateShortcut?: string;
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
  onGenerate,
  generateShortcut,
}: WeekHeaderPresenterProps) {
  return (
    <HeaderBar
      controls
      actions={
        <>
          {onGenerate && (
            <GhostButton
              icon="sparkle"
              label="Generate Drafts"
              shortcut={generateShortcut}
              onClick={onGenerate}
            />
          )}
          {showDisplay && (
            <GhostButton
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
        <GhostButton label="Today" onClick={onToday} />
        <ToolButton icon="back" label={previousLabel} onClick={onPrevious} />
        <ToolButton icon="forward" label={nextLabel} onClick={onNext} />
      </span>
      <Text variant="viewTitle" as="h1">
        {title}
      </Text>
    </HeaderBar>
  );
}
