import { PanelTabs, type PanelTab } from '../primitives';

export type IssueTab = 'comments' | 'activity';

/**
 * `Comments 5 · Activity 3 ●` between the description and the tab: pills in
 * a panel, an underlined switch on the issue page (and an epic's
 * `Issues 10 · Board · Activity 42`).
 */
export function IssueTabsPresenter<V extends string = IssueTab>({
  tabs,
  value,
  page,
  onChange,
}: {
  tabs: readonly PanelTab<V>[];
  value: V;
  page?: boolean;
  onChange: (tab: V) => void;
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
