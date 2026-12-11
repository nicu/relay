import { HeaderBar, HeaderItem, Segmented, Text } from '../primitives';
import { IssueViewControlsPresenter } from './IssueViewControlsPresenter';
import type { IssueViewControls, HeaderViews } from '../view-models/issuesView';
import { headerPanelToggle } from './PanelTogglePresenter';
import type { PanelToggleView } from '../view-models/panelToggle';
import type { CalendarRange } from '../../shared/calendar';
import {
  CalendarRangePresenter,
  CalendarStepperPresenter,
  type CalendarStepperProps,
} from './CalendarStepperPresenter';

interface IssuesViewHeaderPresenterProps {
  title: string;
  count?: number;
  /** New issue, Display, sort and the layout switch, when the view has them. */
  controls?: IssueViewControls;
  /** A quiet line before the actions ("Fetching details 40 of 120"). */
  status?: string;
  /**
   * A view of one day (Standup's): `Today ‹ ›  Sun, Nov 15` after the title
   * and count, so the title stays where every issues view has it.
   */
  day?: {
    label: string;
    stepper: CalendarStepperProps;
    /** Day | Week | Month after it (an issue calendar's, as the Timesheet's). */
    range?: {
      value: CalendarRange;
      /** Those it offers; all when absent. */
      options?: readonly CalendarRange[];
      onChange: (range: CalendarRange) => void;
    };
  };
  /** The page's views (My work's `My work | Standup`), right-most before the panel toggle. */
  views?: HeaderViews;
  /** The right panel's toggle, last: when the page's panel hides. */
  panelToggle?: PanelToggleView;
}

/**
 * `Title  count` on the left; status, then the list's controls (the header
 * sits right over the list, so sort and Display are beside it).
 */
export function IssuesViewHeaderPresenter({
  title,
  count,
  controls,
  status,
  day,
  views,
  panelToggle,
}: IssuesViewHeaderPresenterProps) {
  return (
    <HeaderBar
      testId="issues-view-header"
      controls
      hidden={controls?.hidden}
      onCustomize={controls?.onCustomize}
      actions={
        <>
          {status && (
            <Text testId="issues-view-status" variant="meta">
              {status}
            </Text>
          )}
          {/* Called, not mounted: its fragment's buttons fold one by one. */}
          {controls && IssueViewControlsPresenter(controls)}
          {views && (
            <HeaderItem id="views">
              <Segmented
                testId={views.testId ?? 'issues-view-views'}
                label="View"
                options={views.options}
                value={views.value}
                onChange={views.onChange}
              />
            </HeaderItem>
          )}
          {headerPanelToggle(panelToggle)}
        </>
      }
    >
      <Text testId="issues-view-title" variant="viewTitle" as="h1">
        {title}
      </Text>
      {count !== undefined && (
        <Text testId="issues-view-count" variant="count">
          {count}
        </Text>
      )}
      {day && (
        <>
          <CalendarStepperPresenter {...day.stepper}>
            <Text testId="issues-view-day" variant="meta">
              {day.label}
            </Text>
          </CalendarStepperPresenter>
          {day.range && (
            <CalendarRangePresenter
              range={day.range.value}
              ranges={day.range.options}
              onChange={day.range.onChange}
            />
          )}
        </>
      )}
    </HeaderBar>
  );
}
