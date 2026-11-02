import type { WorklogDraft } from '../../shared/data/models';
import { formatDuration } from '../../shared/calendar';
import { signalTone } from '../../shared/activity';
import { formatClock, formatShortDay, sentenceCase } from '../../shared/format';
import { withoutKey } from '../../shared/issue-key';
import {
  draftKindLabel,
  draftKinds,
  draftStrength,
  draftSummary,
  STRENGTH_NAMES,
  type DraftEvidence,
  type DraftKind,
} from '../../shared/timesheet';
import { useCalendarPrefs } from '../hooks/useCalendarPrefs';
import { runCommand, useCommandHandler } from '../hooks/useCommands';
import { useMenuButton, type MenuEntry } from '../hooks/useContextMenu';
import { usePlatform } from '../hooks/usePlatform';
import { useStore } from '../hooks/useStore';
import { DraftSummaryPresenter } from '../presenters/DraftSummaryPresenter';
import { IssueReasonPresenter } from '../presenters/IssueReasonPresenter';
import { GhostButton, Icon, SourceIcon } from '../primitives';
import { KIND_ICONS } from '../view-models/activityHeatmap';
import { draftLanes } from '../view-models/timesheetDraft';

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

  // What a signal's row does: a commit opens on its remote, a Jira change
  // opens in the issue's activity, a worklog on its Worklogs tab.
  const open = (signal: DraftEvidence) => () => {
    if (signal.commit)
      void runCommand('activity.openCommit', {
        repo: signal.commit.repo,
        sha: signal.commit.sha,
      });
    else
      void runCommand('panel.showEvent', {
        key: draft.issueKey,
        ...(signal.id ? { id: signal.id } : {}),
        at: signal.at,
        ...(signal.kind === 'worklog' ? { tab: 'worklogs' as const } : {}),
      });
  };
  const lead = (signal: DraftEvidence) => (
    <SourceIcon
      name={KIND_ICONS[signal.kind]}
      tone={signalTone(signal.commit?.repo, repos)}
    />
  );
  const labelOf = (signal: DraftEvidence) =>
    signal.commit
      ? withoutKey(signal.label, draft.issueKey)
      : sentenceCase(signal.label);

  /** One signal in its submenu, with its time (and a commit's short sha), in mono so they line up. */
  const signalRow = (signal: DraftEvidence): MenuEntry => ({
    label: labelOf(signal),
    lead: lead(signal),
    meta: signal.commit
      ? `${clock(signal.at)} · ${signal.commit.sha.slice(0, 7)}`
      : clock(signal.at),
    metaMono: true,
    run: open(signal),
  });

  /** A kind: its one signal, or `N commits ›` / the status path › and the rest. */
  const kindRow = (group: DraftKind): MenuEntry => {
    const { kind, signals } = group;
    const [first] = signals;
    if (signals.length === 1)
      return {
        label: labelOf(first),
        lead: lead(first),
        run: open(first),
      };
    const branch =
      kind === 'commit' &&
      new Set(signals.map((s) => s.commit?.branch)).size === 1 &&
      first.commit?.branch
        ? { repo: first.commit.repo, branch: first.commit.branch }
        : null;
    return {
      label: draftKindLabel(group),
      lead: lead(first),
      wide: true,
      submenu: () => [
        ...(branch
          ? [
              {
                label: `Open ${branch.branch} in Browser`,
                lead: <Icon name="branch" size="sm" />,
                run: () => void runCommand('activity.openBranch', branch),
              },
              { separator: true as const },
            ]
          : []),
        ...signals.map(signalRow),
      ],
      run: () => {},
    };
  };

  const entries = (): MenuEntry[] => [
    ...draftKinds(draft).map(kindRow),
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
        {
          label: 'Discard',
          shortcut: shortcutFor('worklog.delete'),
          onClick: () => void runCommand('timesheet.discardDrafts', ids),
        },
      ]}
    />
  );
}
