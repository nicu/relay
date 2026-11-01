import type { Ref } from 'react';
import { GhostButton } from '../primitives';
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
  };
}

/**
 * `+ New issue  ⚙ View  ☰ ▦`: the layout switch last. A fragment, so a header calling it folds each on its own.
 */
export function IssueViewControlsPresenter({
  onNewIssue,
  newIssueShortcut,
  display,
  layout,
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
          onChange={layout.onChange}
        />
      )}
    </>
  );
}
