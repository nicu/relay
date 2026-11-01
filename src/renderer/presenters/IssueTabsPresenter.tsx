import type { ReactNode } from 'react';
import type { ThreadTab } from '../../shared/issue-thread';
import { PanelTabs, type PanelTab } from '../primitives';

export type IssueTab = ThreadTab;

/**
 * `Comments 5 · Activity 3 ●` between the description and the tab: pills in
 * a panel, an underlined switch on the issue page (and an epic's
 * `Issues 10 · Board · Activity 42`).
 */
export function IssueTabsPresenter<V extends string = IssueTab>({
  tabs,
  value,
  page,
  flush,
  end,
  onChange,
}: {
  tabs: readonly PanelTab<V>[];
  value: V;
  page?: boolean;
  /** No bleed into side padding (the epic page). */
  flush?: boolean;
  /** Controls at the bar's far end (the thread's sort order). */
  end?: ReactNode;
  onChange: (tab: V) => void;
}) {
  return (
    <PanelTabs
      testId="issue-tabs"
      label="Show"
      tabs={tabs}
      value={value}
      variant={page ? 'underline' : 'segmented'}
      flush={flush}
      end={end}
      onChange={onChange}
    />
  );
}
