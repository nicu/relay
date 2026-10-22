import type { WorklogDraft } from '../../shared/data/models';
import type { ActivityKind } from '../../shared/activity';
import { formatDuration } from '../../shared/calendar';
import { formatClock, formatDay } from '../../shared/format';
import { useCalendarPrefs } from '../hooks/useCalendarPrefs';
import { runCommand } from '../hooks/useCommands';
import { usePlatform } from '../hooks/usePlatform';
import { DraftEvidencePresenter } from '../presenters/DraftEvidencePresenter';
import { IssueReasonPresenter } from '../presenters/IssueReasonPresenter';

const KINDS: Record<ActivityKind, string> = {
  commit: 'commit',
  comment: 'comment',
  status: 'status move',
  created: 'created',
  assigned: 'assigned to you',
  handoff: 'hand-off',
  field: 'field change',
  worklog: 'worklog',
};

const weekday = new Intl.DateTimeFormat(undefined, { weekday: 'short' });

/**
 * A timesheet draft in the Timesheet's side panel: what it proposes and
 * why, its actions, and the signals it was made from (with their weights).
 */
export function TimesheetDraftContainer({ draft }: { draft: WorklogDraft }) {
  const { timeFormat } = useCalendarPrefs();
  const { shortcutFor } = usePlatform();
  const started = new Date(draft.startedAt);
  const text = `Draft · ${formatDuration(draft.seconds)} on ${formatDay(started)} · ${draft.reason}`;
  const ids = { ids: [draft.id] };
  return (
    <IssueReasonPresenter
      reason={{ text }}
      extra={
        draft.evidence.length > 0 && (
          <DraftEvidencePresenter
            heading={
              draft.carried
                ? 'Signals on the day it was carried from'
                : 'Signals that day'
            }
            rows={draft.evidence.map((signal) => {
              const at = new Date(signal.at);
              return {
                // `Fri 2, 15:30`: weekday first, whatever the locale's order.
                when: `${weekday.format(at)} ${at.getDate()}, ${formatClock(at, timeFormat)}`,
                kind: KINDS[signal.kind],
                label: signal.label,
                weight: `×${signal.weight}`,
                ...(signal.commit
                  ? {
                      // The branch first: it's the part that gives way.
                      source: [
                        ...(signal.commit.branch
                          ? [
                              {
                                icon: 'branch' as const,
                                text: signal.commit.branch,
                              },
                            ]
                          : []),
                        { icon: 'repo' as const, text: signal.commit.repo },
                        {
                          icon: 'commit' as const,
                          text: signal.commit.sha.slice(0, 7),
                        },
                      ],
                    }
                  : {}),
              };
            })}
          />
        )
      }
      actions={[
        ...(draft.issueKey
          ? [
              {
                label: 'Accept',
                shortcut: shortcutFor('timesheet.acceptDrafts'),
                onClick: () => void runCommand('timesheet.acceptDrafts', ids),
              },
            ]
          : []),
        {
          label: draft.issueKey ? 'Edit…' : 'Assign…',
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
