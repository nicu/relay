import { Segmented, type SegmentedOption } from '../primitives';

/**
 * The side panel's one switch, inline in its header's `tabs`: its panes
 * (`Epic · PAY-776` on an epic's page, `Project · PAY-776` on a
 * project's). A `Segmented`, as Inbox's `All | Unread`. The Assistant is
 * no pane: its chat docks under them.
 */
export function SidePanelSwitchPresenter({
  panes,
  shown,
  onShow,
}: {
  panes: readonly SegmentedOption<string>[];
  shown: string;
  onShow: (pane: string) => void;
}) {
  return (
    <Segmented
      testId="side-panel-switch"
      label="Side panel"
      options={panes}
      value={shown}
      onChange={onShow}
    />
  );
}
