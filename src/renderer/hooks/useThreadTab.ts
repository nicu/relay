import { useState } from 'react';
import {
  openingTab,
  rememberTab,
  type threadFocus,
  type ThreadTab,
} from '../../shared/issue-thread';
import { usePersistentState } from './usePersistentState';

/**
 * An issue's thread tab: where it opens (`openingTab`), and the one last
 * chosen on it, remembered, so coming back to the issue (Back, its row
 * again) shows that tab.
 */
export function useThreadTab(
  issueKey: string,
  focus: ReturnType<typeof threadFocus>,
  start?: ThreadTab,
) {
  const [remembered, setRemembered] = usePersistentState<
    Record<string, ThreadTab>
  >('relay.threadTabs', {});
  const opening = () => openingTab(focus, start, remembered[issueKey]);
  const [chosen, setChosen] = useState(() => ({
    issueKey,
    tab: opening(),
  }));
  // Another issue in the same panel: its own tab.
  const tab = chosen.issueKey === issueKey ? chosen.tab : opening();
  if (chosen.issueKey !== issueKey) setChosen({ issueKey, tab });
  const setTab = (next: ThreadTab) => {
    setChosen({ issueKey, tab: next });
    setRemembered((all) => rememberTab(all, issueKey, next));
  };
  return [tab, setTab] as const;
}
