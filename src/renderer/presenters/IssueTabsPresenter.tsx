import { PanelTabs, type PanelTab } from '../primitives';

export type IssueTab = 'changes' | 'comments' | 'activity';

/** `Changes 4 · Comments 5 · Activity 3 ●` between the description and the tab. */
export function IssueTabsPresenter({
  tabs,
  value,
  onChange,
}: {
  tabs: readonly PanelTab<IssueTab>[];
  value: IssueTab;
  onChange: (tab: IssueTab) => void;
}) {
  return (
    <PanelTabs label="Show" tabs={tabs} value={value} onChange={onChange} />
  );
}
