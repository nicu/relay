import type { Ref } from 'react';
import type { CalendarRange } from '../../shared/calendar';
import type { PluginActionView } from '../view-models/plugins';
import {
  GhostButton,
  HeaderBar,
  HeaderItem,
  HeaderMenu,
  Segmented,
  Text,
  type IconName,
} from '../primitives';
import {
  CalendarRangePresenter,
  CalendarStepperPresenter,
} from './CalendarStepperPresenter';
import { headerPanelToggle } from './PanelTogglePresenter';
import type { PanelToggleView } from '../view-models/panelToggle';
import type { ToolbarView } from '../view-models/toolbarCustomizer';
import type { HeaderViews } from '../view-models/issuesView';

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
  /** The page's views, right-most (Activity's `Signals | Standup`). */
  views?: HeaderViews;
  /** What plugins add here (slot `timesheet.header`): Export's items. */
  pluginActions?: PluginActionView[];
  /** Export's `HeaderItem` priority: it folds first. */
  pluginMenuPriority?: number;
  onPluginAction?: (command: string) => void;
  /** The page's own buttons, before View (Activity's Link Repositories…). */
  tools?: readonly {
    id: string;
    icon: IconName;
    label: string;
    /** The tooltip's name, when it says more than the label. */
    title?: string;
    shortcut?: string;
    onClick: () => void;
  }[];
  /** The right panel's toggle, last: when the page's panel hides. */
  panelToggle?: PanelToggleView;
  /**
   * Customize toolbar (the Timesheet's, docs/toolbars.md): Export, Drafts
   * and View by id, kept in its ⋯; the stepper and the range never.
   */
  toolbar?: ToolbarView;
}

/**
 * `Today ‹ ›  Week of 5 Oct` … `View` `Day | Week | Month`. The stepper
 * leads, so it stays put whatever the title's length; the range sits
 * right-most so it stays put when View comes and goes. Each day's header
 * says its time logged; the sidebar counts the week's drafts.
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
  pluginActions = [],
  pluginMenuPriority = 0,
  onPluginAction,
  views,
  tools = [],
  panelToggle,
  toolbar,
}: WeekHeaderPresenterProps) {
  return (
    <HeaderBar
      testId="week-header"
      controls
      hidden={toolbar?.hidden}
      onCustomize={toolbar?.onCustomize}
      actions={
        <>
          {pluginActions.length > 0 && (
            <HeaderItem priority={pluginMenuPriority} id="export">
              <HeaderMenu
                testId="week-header-export"
                icon="lucide:share"
                label="Export"
                items={pluginActions.map((action) => ({
                  testId: {
                    id: 'plugin-action',
                    'data-command': action.command,
                  },
                  icon: action.icon,
                  label: action.title,
                  disabled: action.disabled,
                  onClick: () => onPluginAction?.(action.command),
                }))}
              />
            </HeaderItem>
          )}
          {tools.map((tool) => (
            <GhostButton
              key={tool.id}
              testId={`week-header-${tool.id}`}
              icon={tool.icon}
              label={tool.label}
              title={tool.title}
              shortcut={tool.shortcut}
              onClick={tool.onClick}
            />
          ))}
          {onToggleDrafts && (
            <HeaderItem id="drafts">
              <GhostButton
                testId="week-header-drafts"
                icon="pencil"
                label="Drafts"
                popup="menu"
                pressed={draftsOpen ?? false}
                buttonRef={draftsButtonRef}
                onClick={onToggleDrafts}
              />
            </HeaderItem>
          )}
          {showDisplay && (
            <HeaderItem id="display">
              <GhostButton
                testId="week-header-view"
                icon="sliders"
                label="View"
                popup="menu"
                pressed={displayOpen ?? false}
                buttonRef={displayButtonRef}
                onClick={onToggleDisplay}
              />
            </HeaderItem>
          )}
          {range && onRangeChange && (
            <CalendarRangePresenter range={range} onChange={onRangeChange} />
          )}
          {views && (
            <Segmented
              testId={views.testId ?? 'week-header-views'}
              label="View"
              options={views.options}
              value={views.value}
              onChange={views.onChange}
            />
          )}
          {headerPanelToggle(panelToggle)}
        </>
      }
    >
      <CalendarStepperPresenter
        previousLabel={previousLabel}
        nextLabel={nextLabel}
        onPrevious={onPrevious}
        onToday={onToday}
        onNext={onNext}
      >
        <Text testId="week-title" variant="viewTitle" as="h1">
          {title}
        </Text>
      </CalendarStepperPresenter>
    </HeaderBar>
  );
}
