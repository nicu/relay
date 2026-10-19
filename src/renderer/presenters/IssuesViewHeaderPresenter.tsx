import { HeaderBar, Text } from '../primitives';
import {
  IssueViewControlsPresenter,
  type IssueViewControls,
} from './IssueViewControlsPresenter';

interface IssuesViewHeaderPresenterProps {
  title: string;
  count?: number;
  /** New issue, Display, sort and the layout switch, when the view has them. */
  controls?: IssueViewControls;
  /** A quiet line before the actions ("Fetching details 40 / 120"). */
  status?: string;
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
}: IssuesViewHeaderPresenterProps) {
  return (
    <HeaderBar
      controls
      actions={
        <>
          {status && <Text variant="meta">{status}</Text>}
          {/* Called, not mounted: its fragment's buttons fold one by one. */}
          {controls && IssueViewControlsPresenter(controls)}
        </>
      }
    >
      <Text variant="viewTitle" as="h1">
        {title}
      </Text>
      {count !== undefined && <Text variant="count">{count}</Text>}
    </HeaderBar>
  );
}
