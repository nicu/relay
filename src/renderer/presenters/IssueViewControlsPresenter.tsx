import type { ComponentProps, Ref } from 'react';
import { GhostButton } from '../primitives';
import { SortDirectionPresenter } from './SortDirectionPresenter';
import {
  ViewModeSwitchPresenter,
  type IssuesViewMode,
} from './ViewModeSwitchPresenter';

/**
 * An issue list's controls, each drawn when given: New issue, Display,
 * sort direction, layout.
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
  sort?: ComponentProps<typeof SortDirectionPresenter>;
  layout?: {
    mode: IssuesViewMode;
    onChange: (mode: IssuesViewMode) => void;
    /** Offers Timeline (an epic's issues). */
    timeline?: boolean;
  };
}

/**
 * `+ New issue  ⚙ Display  ⇅  ☰ ▦`, the switch last as every header has
 * it. A fragment, so a header calling it folds each on its own.
 */
export function IssueViewControlsPresenter({
  onNewIssue,
  newIssueShortcut,
  display,
  sort,
  layout,
}: IssueViewControls) {
  return (
    <>
      {onNewIssue && (
        <GhostButton
          key="new"
          icon="plus"
          label="New issue"
          shortcut={newIssueShortcut}
          onClick={onNewIssue}
        />
      )}
      {display && (
        <GhostButton
          key="display"
          icon="sliders"
          label="Display"
          popup="menu"
          pressed={display.open}
          buttonRef={display.buttonRef}
          onClick={display.onToggle}
        />
      )}
      {sort && <SortDirectionPresenter key="sort" {...sort} />}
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
