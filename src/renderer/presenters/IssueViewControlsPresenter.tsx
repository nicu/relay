import { GhostButton, HeaderItem } from '../primitives';
import { ViewModeSwitchPresenter } from './ViewModeSwitchPresenter';
import type { IssueViewControls } from '../view-models/issuesView';

/**
 * `+ New issue  Move to next release  Zoom ▾ | November 2026 ▾  ⚙ View  ☰ ▦`: the page's tools before View, the layout switch last. A fragment, so a header calling it folds each on its own; New issue, View and the layouts by their Customize toolbar ids (`TOOLBARS.issues`), the calendar's period never.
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
        <HeaderItem key="new" id="newIssue">
          <GhostButton
            testId="issue-view-controls-new-issue"
            icon="plus"
            label="New issue"
            shortcut={newIssueShortcut}
            onClick={onNewIssue}
          />
        </HeaderItem>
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
        <HeaderItem key="display" id="display">
          <GhostButton
            testId="issue-view-controls-display"
            icon="sliders"
            label="View"
            popup="menu"
            pressed={display.open}
            buttonRef={display.buttonRef}
            onClick={display.onToggle}
          />
        </HeaderItem>
      )}
      {layout && (
        <HeaderItem key="layout" id="layout">
          <ViewModeSwitchPresenter
            mode={layout.mode}
            options={layout.options}
            onChange={layout.onChange}
          />
        </HeaderItem>
      )}
    </>
  );
}
