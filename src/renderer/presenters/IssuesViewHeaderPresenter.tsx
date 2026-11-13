import { HeaderBar, Text } from '../primitives';
import {
  IssueViewControlsPresenter,
  type IssueViewControls,
} from './IssueViewControlsPresenter';
import {
  headerPanelToggle,
  type PanelToggleView,
} from './PanelTogglePresenter';

interface IssuesViewHeaderPresenterProps {
  title: string;
  count?: number;
  /** New issue, Display, sort and the layout switch, when the view has them. */
  controls?: IssueViewControls;
  /** A quiet line before the actions ("Fetching details 40 / 120"). */
  status?: string;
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
  panelToggle,
}: IssuesViewHeaderPresenterProps) {
  return (
    <HeaderBar
      testId="issues-view-header"
      controls
      actions={
        <>
          {status && (
            <Text testId="issues-view-status" variant="meta">
              {status}
            </Text>
          )}
          {/* Called, not mounted: its fragment's buttons fold one by one. */}
          {controls && IssueViewControlsPresenter(controls)}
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
    </HeaderBar>
  );
}
