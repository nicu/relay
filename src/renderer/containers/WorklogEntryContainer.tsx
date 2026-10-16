import { useState } from 'react';
import { formatDuration } from '../../shared/calendar';
import type { IssueWorklog } from '../../shared/data/models';
import { formatClock, formatDay } from '../../shared/format';
import { useActivityMenu } from '../hooks/useActivityMenu';
import { runCommand } from '../hooks/useCommands';
import { menuTriggers } from '../hooks/useContextMenu';
import { useIssueLinks } from '../hooks/useIssueLinks';
import { useStore } from '../hooks/useStore';
import { ThreadEntryPresenter } from '../presenters/ThreadEntryPresenter';
import { SyncMark, type MenuPoint } from '../primitives';
import { syncMarkView } from '../view/syncStatus';

/**
 * One worklog on an issue's Worklogs tab: who, how long, when they started,
 * and its note. The user's own have Edit and Delete in their menu.
 */
export function WorklogEntryContainer({
  issueKey,
  issueSummary,
  worklog,
  mine,
  focused,
  separated,
}: {
  issueKey: string;
  issueSummary: string;
  worklog: IssueWorklog;
  mine: boolean;
  focused?: boolean;
  separated?: boolean;
}) {
  const linkFor = useIssueLinks();
  const activityMenu = useActivityMenu();
  const { timeFormat } = useStore('app.preferences');
  const [menuOpen, setMenuOpen] = useState(false);
  const asWorklog = {
    id: worklog.id,
    issueKey,
    issueSummary,
    startedAt: worklog.startedAt,
    seconds: worklog.seconds,
    comment: worklog.comment,
  };
  const showMenu = (at?: MenuPoint) => {
    setMenuOpen(true);
    const own = mine
      ? [
          {
            label: 'Edit Worklog…',
            run: () => void runCommand('worklog.edit', { worklog: asWorklog }),
          },
          {
            label: 'Delete Worklog',
            run: () => void runCommand('worklog.delete', { ids: [worklog.id] }),
          },
          { separator: true as const },
        ]
      : [];
    void activityMenu(issueKey, null, own, at).finally(() =>
      setMenuOpen(false),
    );
  };
  const mark = syncMarkView('worklog', worklog);
  return (
    <ThreadEntryPresenter
      actor={mine ? 'You' : (worklog.author?.name ?? 'Someone')}
      avatarUrl={worklog.author?.avatarUrl}
      text={`logged ${formatDuration(worklog.seconds)}`}
      time={`${formatDay(worklog.startedAt)}, ${formatClock(worklog.startedAt, timeFormat)}`}
      mark={mark && <SyncMark {...mark} />}
      body={
        worklog.comment ? { kind: 'text', text: worklog.comment } : undefined
      }
      menuLabel="Worklog options"
      menuOpen={menuOpen}
      onContextMenu={menuTriggers(showMenu).onContextMenu}
      onMenu={showMenu}
      linkFor={linkFor}
      focused={focused}
      separated={separated}
    />
  );
}
