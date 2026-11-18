import type { WorklogDraft } from '../../shared/data/models';
import { formatDuration } from '../../shared/calendar';
import { formatClock, formatShortDay } from '../../shared/format';
import {
  draftStrength,
  draftSummary,
  STRENGTH_NAMES,
} from '../../shared/timesheet';
import { useCalendarPrefs } from '../hooks/useCalendarPrefs';
import { runCommand, useCommandHandler } from '../hooks/useCommands';
import { useMenuButton, type MenuEntry } from '../hooks/useContextMenu';
import { usePlatform } from '../hooks/usePlatform';
import { useSignalEntries } from '../hooks/useSignalEntries';
import { useStore } from '../hooks/useStore';
import { TIMER_ORIGIN_NAMES } from '../../shared/timers';
import { DraftSummaryPresenter } from '../presenters/DraftSummaryPresenter';
import { IssueReasonPresenter } from '../presenters/IssueReasonPresenter';
import { GhostButton, Icon } from '../primitives';
import { draftLanes } from '../view-models/timesheetDraft';

/**
 * A timesheet draft over its issue in the Timesheet's side panel
 * (reference/why-draft/new), as Inbox says why an item is there: `Drafted
 * because: 1 commit, 4 status moves`, and Signals, a menu of what it rests
 * on (its summary on top, then each signal with its weight); Accept, Edit…,
 * Pin or Unpin, and Discard under it. A timer's entry has its own card:
 * its time, where it was started from, Accept, Edit Timer… and Delete.
 */
export function TimesheetDraftContainer({ draft }: { draft: WorklogDraft }) {
  const { shortcutFor } = usePlatform();
  const { timeFormat } = useCalendarPrefs();
  const repos = (useStore('app.preferences')?.repositories ?? []).map(
    (repo) => repo.name,
  );
  const menu = useMenuButton();
  const signalEntries = useSignalEntries();
  const ids = { ids: [draft.id] };
  const count = draft.evidence.length;
  // A carried draft's signals are the day it was carried from.
  const signalsDay = count > 0 ? draft.evidence[0].at : draft.startedAt;
  const clock = (at: number) => formatClock(new Date(at), timeFormat);

  const summary = () => {
    const lanes = draftLanes(draft, repos);
    const strength = draftStrength(draft.evidence);
    const span = lanes.span;
    return (
      <DraftSummaryPresenter
        meta={`· ${formatDuration(draft.seconds)} · ${formatShortDay(draft.startedAt, { month: true })}`}
        strength={{ level: strength, label: STRENGTH_NAMES[strength] }}
        {...(draft.carried
          ? { from: formatShortDay(signalsDay, { near: draft.startedAt }) }
          : {})}
        lanes={lanes.lanes}
        axis={lanes.axis}
        {...(span && span.last - span.first >= 60_000
          ? {
              active: `Active ${clock(span.first)} – ${clock(span.last)} · ${formatDuration((span.last - span.first) / 1000)}`,
            }
          : {})}
      />
    );
  };

  const entries = (): MenuEntry[] => [
    ...signalEntries(draft.issueKey, draft.evidence),
    { separator: true },
    {
      label: 'Not right? Change the issue or day…',
      lead: <Icon name="pencil" size="sm" />,
      run: () => void runCommand('timesheet.editDraft', { draft }),
    },
  ];

  useCommandHandler(
    'timesheet.draftSignals',
    () => void menu.show(entries(), { label: 'Signals', banner: summary() }),
    count > 0,
  );

  // A timer's entry (docs/plans/playbooks.md › Timers): tracked time, not
  // a draft: its time, where it was started from, and Accept, Edit, Delete.
  if (draft.timer) {
    const { runningSince, from } = draft.timer;
    return (
      <IssueReasonPresenter
        reason={{
          lead: runningSince === null ? 'Timer:' : 'Timer running:',
          text: [
            formatDuration(draft.seconds),
            runningSince !== null && `since ${clock(runningSince)}`,
            from && `started from ${TIMER_ORIGIN_NAMES[from]}`,
          ]
            .filter(Boolean)
            .join(' · '),
        }}
        actions={[
          ...(runningSince === null
            ? [
                {
                  label: 'Accept',
                  shortcut: shortcutFor('timesheet.acceptDrafts'),
                  onClick: () => void runCommand('timesheet.acceptDrafts', ids),
                },
              ]
            : []),
          {
            label: 'Edit Timer…',
            onClick: () => void runCommand('timesheet.editDraft', { draft }),
          },
          {
            label: 'Delete',
            shortcut: shortcutFor('worklog.delete'),
            onClick: () => void runCommand('worklog.delete', ids),
          },
        ]}
      />
    );
  }

  return (
    <IssueReasonPresenter
      reason={{
        // A carried one says where from; its signals are that day's.
        ...(draft.carried
          ? {
              lead: 'Carried over from',
              text: formatShortDay(signalsDay, { near: draft.startedAt }),
            }
          : {
              lead: 'Drafted because:',
              text: count > 0 ? draftSummary(draft) : 'it fills the day',
            }),
        ...(count > 0
          ? {
              end: (
                <GhostButton
                  label="Signals"
                  popup="menu"
                  pressed={menu.open}
                  shortcut={shortcutFor('timesheet.draftSignals')}
                  buttonRef={menu.buttonRef}
                  onClick={() =>
                    void runCommand('timesheet.draftSignals', undefined)
                  }
                />
              ),
            }
          : {}),
      }}
      actions={[
        {
          label: 'Accept',
          shortcut: shortcutFor('timesheet.acceptDrafts'),
          onClick: () => void runCommand('timesheet.acceptDrafts', ids),
        },
        {
          label: 'Edit…',
          onClick: () => void runCommand('timesheet.editDraft', { draft }),
        },
        draft.pinned
          ? {
              label: 'Unpin',
              shortcut: shortcutFor('timesheet.unpinDrafts'),
              onClick: () => void runCommand('timesheet.unpinDrafts', ids),
            }
          : {
              label: 'Pin',
              shortcut: shortcutFor('timesheet.pinDrafts'),
              onClick: () => void runCommand('timesheet.pinDrafts', ids),
            },
        {
          label: 'Discard',
          shortcut: shortcutFor('worklog.delete'),
          onClick: () => void runCommand('timesheet.discardDrafts', ids),
        },
      ]}
    />
  );
}
