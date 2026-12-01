import { GhostButton } from '../primitives';
import { ViewModeSwitchPresenter } from './ViewModeSwitchPresenter';
import type { IssueViewControls } from '../view-models/issuesView';

/**
 * `+ New issue  Move to next release  Zoom ▾ | November 2026 ▾  ⚙ View  ☰ ▦`: the page's tools before View, the layout switch last. A fragment, so a header calling it folds each on its own.
 */
export function IssueViewControlsPresenter({
  onNewIssue,
  newIssueShortcut,
  display,
  layout,
  calendar,
  tools = [],
}: IssueViewControls) {
  return (
    <>
      {tools.map((tool) => (
        <GhostButton
          testId={tool.id}
          key={tool.id}
          icon={tool.icon}
          label={tool.label}
          shortcut={tool.shortcut}
          onClick={tool.onClick}
        />
      ))}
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
          options={layout.options}
          onChange={layout.onChange}
        />
      )}
    </>
  );
}
