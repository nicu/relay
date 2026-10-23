import type { WorklogDraft } from '../../shared/data/models';
import { formatDuration } from '../../shared/calendar';
import { formatClock } from '../../shared/format';
import { draftStrength, STRENGTH_NAMES } from '../../shared/timesheet';
import { useCalendarPrefs } from '../hooks/useCalendarPrefs';
import { runCommand, useCommandHandler } from '../hooks/useCommands';
import { useMenuButton, type MenuEntry } from '../hooks/useContextMenu';
import { usePlatform } from '../hooks/usePlatform';
import { useStore } from '../hooks/useStore';
import { DraftSummaryPresenter } from '../presenters/DraftSummaryPresenter';
import { IssueReasonPresenter } from '../presenters/IssueReasonPresenter';
import { GhostButton, Icon, SourceIcon, WeightPill } from '../primitives';
import {
  draftGroups,
  draftLanes,
  draftSummary,
  evidenceTone,
  KINDS,
} from '../view/draftShape';

const weekday = new Intl.DateTimeFormat(undefined, { weekday: 'short' });
const month = new Intl.DateTimeFormat(undefined, { month: 'short' });

/**
 * `Tue 13`: the weekday and the date, with the month when it isn't the
 * draft's (`Thu 25 Jun`) and the year when that isn't either.
 */
function shortDay(at: number, draftAt: number = at) {
  const date = new Date(at);
  const draft = new Date(draftAt);
  const otherYear = date.getFullYear() !== draft.getFullYear();
  const otherMonth = otherYear || date.getMonth() !== draft.getMonth();
  return [
    weekday.format(date),
    date.getDate(),
    ...(otherMonth ? [month.format(date)] : []),
    ...(otherYear ? [date.getFullYear()] : []),
  ].join(' ');
}

/**
 * A timesheet draft over its issue in the Timesheet's side panel
 * (reference/why-draft/new), as Inbox says why an item is there: `Drafted
 * because: 1 commit, 4 status moves`, and Signals, a menu of what it rests
 * on (its summary on top, then each signal with its weight); Accept, Edit…
 * and Discard under it.
 */
export function TimesheetDraftContainer({ draft }: { draft: WorklogDraft }) {
  const { shortcutFor } = usePlatform();
  const { timeFormat } = useCalendarPrefs();
  const repos = (useStore('app.preferences')?.repositories ?? []).map(
    (repo) => repo.name,
  );
  const menu = useMenuButton();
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
        meta={`· ${formatDuration(draft.seconds)} · ${shortDay(draft.startedAt)} ${month.format(draft.startedAt)}`}
        strength={{ level: strength, label: STRENGTH_NAMES[strength] }}
        {...(draft.carried
          ? { from: shortDay(signalsDay, draft.startedAt) }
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
    ...draftGroups(draft).flatMap((group): MenuEntry[] => {
      const first = clock(group.signals[0].at);
      const last = clock(group.signals.at(-1)!.at);
      return [
        {
          header: `${group.name} · ${first === last ? first : `${first} – ${last}`}`,
        },
        ...group.signals.map((signal): MenuEntry => ({
          label: signal.label,
          lead: (
            <SourceIcon
              name={KINDS[signal.kind].icon}
              tone={evidenceTone(signal, repos)}
            />
          ),
          // A worklog's says its hours in its label.
          ...(signal.kind === 'worklog'
            ? {}
            : { status: <WeightPill weight={signal.weight} /> }),
          meta: clock(signal.at),
          run: () => {},
        })),
      ];
    }),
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

  return (
    <IssueReasonPresenter
      reason={{
        // A carried one says where from; its signals are that day's.
        ...(draft.carried
          ? {
              lead: 'Carried over from',
              text: shortDay(signalsDay, draft.startedAt),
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
        {
          label: 'Discard',
          shortcut: shortcutFor('worklog.delete'),
          onClick: () => void runCommand('timesheet.discardDrafts', ids),
        },
      ]}
    />
  );
}
