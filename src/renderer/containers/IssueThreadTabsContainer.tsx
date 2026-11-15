import type { ThreadTab } from '../../shared/issue-thread';
import { runCommand } from '../hooks/useCommands';
import { usePlatform } from '../hooks/usePlatform';
import { useStore } from '../hooks/useStore';
import { IssueTabsPresenter } from '../presenters/IssueTabsPresenter';
import { SortDirectionPresenter } from '../presenters/SortDirectionPresenter';
import { GhostButton, type PanelTab } from '../primitives';

/** An issue's tabs, with Only my worklogs on Worklogs and the threads' order. */
export function IssueThreadTabsContainer({
  tabs,
  shown,
  page,
  onChange,
}: {
  tabs: PanelTab<ThreadTab>[];
  shown: ThreadTab;
  page?: boolean;
  onChange: (tab: ThreadTab) => void;
}) {
  const { shortcutFor } = usePlatform();
  const { threadOldestFirst, worklogsMineOnly } = useStore('app.preferences');
  return (
    <IssueTabsPresenter
      tabs={tabs}
      value={shown}
      page={page}
      onChange={onChange}
      end={
        <>
          {shown === 'worklogs' && (
            <GhostButton
              icon="person"
              label="Only my worklogs"
              iconOnly
              pressed={worklogsMineOnly}
              shortcut={shortcutFor('issue.toggleOwnWorklogs')}
              onClick={() =>
                void runCommand('issue.toggleOwnWorklogs', undefined)
              }
            />
          )}
          {/* Overlapping work keeps its own order: in progress, then closed. */}
          {shown !== 'files' && (
            <SortDirectionPresenter
              ordering="Date"
              direction={threadOldestFirst ? 'asc' : 'desc'}
              shortcut={shortcutFor('issue.toggleThreadOrder')}
              onToggle={() =>
                void runCommand('issue.toggleThreadOrder', undefined)
              }
            />
          )}
        </>
      }
    />
  );
}
