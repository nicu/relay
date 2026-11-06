import type { Ref } from 'react';
import { GhostButton } from '../primitives';
import {
  ViewModeSwitchPresenter,
  type IssuesViewMode,
} from './ViewModeSwitchPresenter';

/** A button that opens its menu under it (`useMenuButton`). */
export interface MenuButtonControl {
  open: boolean;
  buttonRef?: Ref<HTMLButtonElement>;
  onToggle: () => void;
}

/**
 * An issue list's controls, each drawn when given: New issue, View (its
 * grouping, ordering and direction, what rows show), layout.
 */
export interface IssueViewControls {
  /** New issue (⌘N); none where there's no project to create in. */
  onNewIssue?: () => void;
  newIssueShortcut?: string;
  display?: MenuButtonControl;
  layout?: {
    mode: IssuesViewMode;
    onChange: (mode: IssuesViewMode) => void;
    /** Offers Timeline (an epic's issues). */
    timeline?: boolean;
    /** Offers Calendar (My work, a project's or an epic's issues). */
    calendar?: boolean;
  };
  /** The Timeline's Zoom, while it shows: a menu (in, out, fit, today). */
  zoom?: MenuButtonControl;
  /**
   * The Calendar's period, while it shows (`November 2026`): a menu to
   * step it (today, previous, next) and pick its range (day, week, month).
   */
  calendar?: MenuButtonControl & { title: string };
}

/**
 * `+ New issue  Zoom ▾ | November 2026 ▾  ⚙ View  ☰ ▦`: the layout switch last. A fragment, so a header calling it folds each on its own.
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
      {zoom && (
        <GhostButton
          testId="issue-view-controls-zoom"
          key="zoom"
          icon="lucide:zoom-in"
          label="Zoom"
          popup="menu"
          pressed={zoom.open}
          buttonRef={zoom.buttonRef}
          onClick={zoom.onToggle}
        />
      )}
      {calendar && (
        <GhostButton
          testId="issue-view-controls-calendar"
          key="calendar"
          icon="calendar"
          label={calendar.title}
          popup="menu"
          pressed={calendar.open}
          buttonRef={calendar.buttonRef}
          onClick={calendar.onToggle}
        />
      )}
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
