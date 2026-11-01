import { useState } from 'react';
import { earlierLabel, type ThreadTab } from '../../shared/issue-thread';

/** Long threads show the newest entries; `issue:tab` keys the ones expanded. */
export function useThreadEarlier(issueKey: string) {
  const [shownAll, setShownAll] = useState<Set<string>>(() => new Set());
  const id = (which: ThreadTab) => `${issueKey}:${which}`;
  return {
    showsAll: (which: ThreadTab) => shownAll.has(id(which)),
    /** The line that shows `hidden` older entries, while there are any. */
    earlier: (which: ThreadTab, hidden: number, noun: string) =>
      hidden > 0
        ? {
            label: earlierLabel(hidden, noun),
            onShow: () => setShownAll((all) => new Set(all).add(id(which))),
          }
        : undefined,
  };
}
