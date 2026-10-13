import { PanelTabs, type PanelTab } from '../primitives';

export type IssueTab = 'comments' | 'activity';

/**
 * `Comments 5 · Activity 3 ●` between the description and the tab: pills in
 * a panel, an underlined switch on the issue page.
 */
export function IssueTabsPresenter({
  tabs,
  value,
  page,
  onChange,
}: {
  tabs: readonly PanelTab<IssueTab>[];
  value: IssueTab;
  page?: boolean;
  onChange: (tab: IssueTab) => void;
}) {
  return (
    <PanelTabs
      label="Show"
      tabs={tabs}
      value={value}
      variant={page ? 'underline' : 'segmented'}
      onChange={onChange}
    />
  );
}
