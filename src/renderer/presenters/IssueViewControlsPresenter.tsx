import type { Ref } from 'react';
import type { CalendarRange } from '../../shared/calendar';
import { GhostButton, Text } from '../primitives';
import {
  CalendarRangePresenter,
  CalendarStepperPresenter,
  type CalendarStepperProps,
} from './CalendarStepperPresenter';
import {
  ViewModeSwitchPresenter,
  type IssuesViewMode,
} from './ViewModeSwitchPresenter';

/**
 * An issue list's controls, each drawn when given: New issue, View (its
 * grouping, ordering and direction, what rows show), layout.
 */
export interface IssueViewControls {
  /** New issue (⌘N); none where there's no project to create in. */
  onNewIssue?: () => void;
  newIssueShortcut?: string;
  display?: {
    open: boolean;
    buttonRef?: Ref<HTMLButtonElement>;
    onToggle: () => void;
  };
  layout?: {
    mode: IssuesViewMode;
    onChange: (mode: IssuesViewMode) => void;
    /** Offers Timeline (an epic's issues). */
    timeline?: boolean;
    /** Offers Calendar (My work, a project's issues). */
    calendar?: boolean;
  };
  /** The Calendar's stepper, period and range, while it shows. */
  calendar?: CalendarStepperProps & {
    /** `November 2026`, `Week of 2 Nov`. */
    title: string;
    range: CalendarRange;
    onRangeChange: (range: CalendarRange) => void;
  };
  /** The Timeline's zoom, while it shows: `−  Fit  +  Today`. */
  zoom?: {
    onZoomOut: () => void;
    onFit: () => void;
    onZoomIn: () => void;
    onToday: () => void;
    /** Each one's shortcut, by name. */
    shortcuts: Partial<Record<'out' | 'fit' | 'in' | 'today', string>>;
  };
}

/**
 * `+ New issue  −  Fit  +  Today  ⚙ View  ☰ ▦`: the layout switch last. A fragment, so a header calling it folds each on its own.
 */
export function IssueViewControlsPresenter({
  onNewIssue,
  newIssueShortcut,
  display,
  layout,
  zoom,
  calendar,
}: IssueViewControls) {
  return (
    <>
      {onNewIssue && (
        <GhostButton
          testId="issue-view-controls-new-issue"
          key="new"
          icon="plus"
          label="New issue"
          shortcut={newIssueShortcut}
          onClick={onNewIssue}
        />
      )}
      {zoom && [
        <GhostButton
          testId="issue-view-controls-zoom-out"
          key="zoom-out"
          icon="minus"
          label="Zoom out"
          iconOnly
          shortcut={zoom.shortcuts.out}
          onClick={zoom.onZoomOut}
        />,
        <GhostButton
          testId="issue-view-controls-zoom-fit"
          key="zoom-fit"
          label="Fit"
          title="Fit to width"
          shortcut={zoom.shortcuts.fit}
          onClick={zoom.onFit}
        />,
        <GhostButton
          testId="issue-view-controls-zoom-in"
          key="zoom-in"
          icon="plus"
          label="Zoom in"
          iconOnly
          shortcut={zoom.shortcuts.in}
          onClick={zoom.onZoomIn}
        />,
        <GhostButton
          testId="issue-view-controls-today"
          key="today"
          icon="calendar"
          label="Today"
          title="Scroll to today"
          shortcut={zoom.shortcuts.today}
          onClick={zoom.onToday}
        />,
      ]}
      {calendar && [
        <CalendarStepperPresenter key="calendar-stepper" {...calendar} />,
        <Text key="calendar-title" testId="issue-calendar-title" variant="meta">
          {calendar.title}
        </Text>,
      ]}
      {display && (
        <GhostButton
          testId="issue-view-controls-display"
          key="display"
          icon="sliders"
          label="View"
          popup="menu"
          pressed={display.open}
          buttonRef={display.buttonRef}
          onClick={display.onToggle}
        />
      )}
      {calendar && (
        <CalendarRangePresenter
          key="calendar-range"
          range={calendar.range}
          onChange={calendar.onRangeChange}
        />
      )}
      {layout && (
        <ViewModeSwitchPresenter
          key="layout"
          mode={layout.mode}
          timeline={layout.timeline}
          calendar={layout.calendar}
          onChange={layout.onChange}
        />
      )}
    </>
  );
}
