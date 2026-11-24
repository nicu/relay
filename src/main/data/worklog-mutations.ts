// The user's worklogs, written through the outbox (docs/data-layer.md ›
// Outbox). Adding is undone by cancelling the queued op, or deleting the
// worklog once Jira has it; an edit by queueing the values it replaced; a
// delete by cancelling it, or logging the same time again once pushed.

import { randomUUID } from 'node:crypto';
import type { MutationName, MutationParams } from '../../shared/data/mutations';
import { isoDate, roundToStep, startOfWeek } from '../../shared/calendar';
import type { JiraAccount } from '../../shared/jira-connection';
import type { IssueDetailsRepository } from '../db/issue-details';
import type { IssueRepository } from '../db/issues';
import type { WorklogRepository } from '../db/worklogs';
import type { WorklogFields } from '../jira/worklog-writes';
import type { Outbox, WorklogAddPayload } from '../sync/outbox';
import type { MutationImpl } from './mutations';
import { revertOutboxWrite } from './undo';
import { formatDuration } from '../../shared/format';

export type WorklogMutations = {
  [
    M in Exclude<
      Extract<MutationName, `worklog${string}`>,
      `worklogDrafts${string}`
    >
  ]: MutationImpl<MutationParams<M>>;
};

/** A day's worth: no single worklog is longer. */
const MAX_SECONDS = 24 * 3600;

export function createWorklogMutations(deps: {
  issues: IssueRepository;
  worklogs: WorklogRepository;
  issueDetails: IssueDetailsRepository;
  outbox: Outbox;
  /** The signed-in user, who the new worklogs are by. */
  me: () => JiraAccount | null;
  /** Worklog steps (preference `worklogStepMinutes`): durations round up to them. */
  stepMinutes: () => number;
  /**
   * The working day's length in seconds: rounding up never takes a day's
   * logged time past it. None: no limit.
   */
  workdaySeconds?: () => number;
  newId?: () => string;
}): WorklogMutations {
  const newId = deps.newId ?? randomUUID;

  /**
   * What the working day `startedAt` falls on has left: its length less the
   * time logged on it, but for the worklog `except` (being changed).
   */
  const roomOn = (startedAt: number, except?: string) => {
    const day = deps.workdaySeconds?.();
    if (day === undefined) return undefined;
    const date = isoDate(new Date(startedAt));
    const logged = deps.worklogs
      .week(startOfWeek(date))
      .filter(
        (worklog) =>
          worklog.id !== except &&
          isoDate(new Date(worklog.startedAt)) === date,
      )
      .reduce((sum, worklog) => sum + worklog.seconds, 0);
    return Math.max(0, day - logged);
  };

  /**
   * `kept`: a stored duration left as it is (an edit of the start or
   * comment). `except`: the worklog being changed, whose own time doesn't
   * count against its day.
   */
  const fieldsOf = (
    {
      startedAt,
      seconds,
      comment,
    }: {
      startedAt: number;
      seconds: number;
      comment?: string;
    },
    kept?: number,
    except?: string,
  ): WorklogFields => {
    if (!Number.isFinite(startedAt)) throw new Error('When did you start?');
    if (!(seconds > 0)) throw new Error('Log between 1 minute and 24 hours.');
    const whole =
      seconds === kept
        ? seconds
        : roundToStep(seconds, deps.stepMinutes(), roomOn(startedAt, except));
    if (!(whole >= 60 && whole <= MAX_SECONDS)) {
      throw new Error('Log between 1 minute and 24 hours.');
    }
    return { startedAt, seconds: whole, comment: comment?.trim() || null };
  };
  /**
   * A stored worklog, from the Timesheet's rows or its issue's Worklogs
   * tab, whichever has it: its issue, values, and what a new one copies.
   */
  const stored = (id: string) => {
    const row = deps.worklogs.row(id);
    const issueRow = deps.issueDetails.worklogRow(id);
    const issueKey = row?.issue_key ?? issueRow?.issue_key;
    const source = row ?? issueRow;
    if (!issueKey || !source) throw new Error('That worklog isn’t stored.');
    const issue = deps.issues.byKeys([issueKey]).get(issueKey);
    return {
      id,
      issueKey,
      fields: {
        startedAt: source.started_at,
        seconds: source.seconds,
        comment: source.comment,
      } satisfies WorklogFields,
      issueSummary: row?.issue_summary ?? issue?.summary ?? issueKey,
      epic: row?.epic_key
        ? { key: row.epic_key, summary: row.epic_summary ?? '' }
        : (issue?.epic ?? null),
    };
  };

  /** A stored worklog's fields with a new start or length (a drag). */
  const moved = (
    worklog: ReturnType<typeof stored>,
    { startedAt, seconds }: MutationParams<'worklogMove'>,
  ) =>
    fieldsOf(
      {
        startedAt: startedAt ?? worklog.fields.startedAt,
        seconds: seconds ?? worklog.fields.seconds,
        comment: worklog.fields.comment ?? undefined,
      },
      worklog.fields.seconds,
      worklog.id,
    );

  // A new worklog, its local id made once so redo logs the same one.
  const newWorklog = (params: MutationParams<'worklogAdd'>) => {
    const key = params.key.trim().toUpperCase();
    const issue = deps.issues.byKeys([key]).get(key);
    const payload: WorklogAddPayload = {
      ...fieldsOf(params),
      issueSummary: issue?.summary ?? key,
      epic: issue?.epic ?? null,
      author: deps.me(),
    };
    return { issueKey: key, target: `local:${newId()}`, payload };
  };
  const queueAdd = (worklog: ReturnType<typeof newWorklog>) =>
    deps.outbox.enqueue({
      ...worklog,
      kind: 'worklog.add',
      base: null,
      origin: 'app',
    });
  const queueEdit = (
    worklog: ReturnType<typeof stored>,
    fields: WorklogFields,
  ) =>
    deps.outbox.enqueue({
      issueKey: worklog.issueKey,
      kind: 'worklog.edit',
      target: worklog.id,
      payload: fields,
      base: worklog.fields,
      origin: 'app',
    });
  const queueDelete = (issueKey: string, id: string) =>
    deps.outbox.enqueue({
      issueKey,
      kind: 'worklog.delete',
      target: id,
      payload: null,
      base: null,
      origin: 'app',
    });

  return {
    worklogAdd: {
      run: (params) => void queueAdd(newWorklog(params)),
      undoable: (params) => {
        const worklog = newWorklog(params);
        const what = `${formatDuration(worklog.payload.seconds)} on ${worklog.issueKey}`;
        let op: number | null = null;
        return {
          label: `Log ${what}`,
          done: `Logged ${what}`,
          capture: () =>
            revertOutboxWrite(() => undefined, {
              cancelPending: () => op !== null && deps.outbox.cancel(op),
              // Jira has it (or is taking it): delete it there too; a delete
              // queued behind the push follows Jira's id once known.
              queueInverse: () =>
                void queueDelete(
                  worklog.issueKey,
                  deps.outbox.jiraId(worklog.target) ?? worklog.target,
                ),
            }),
          apply: () => {
            op = queueAdd(worklog);
          },
        };
      },
    },
    worklogEdit: {
      run: (params) => {
        const worklog = stored(params.id);
        void queueEdit(
          worklog,
          fieldsOf(params, worklog.fields.seconds, worklog.id),
        );
      },
      undoable: (params) => {
        const worklog = stored(params.id);
        const fields = fieldsOf(params, worklog.fields.seconds, worklog.id);
        return {
          label: `Change worklog on ${worklog.issueKey}`,
          done: `Changed worklog on ${worklog.issueKey}`,
          capture: () => {
            const before = stored(params.id).fields;
            return () => void queueEdit(stored(params.id), before);
          },
          apply: () => void queueEdit(stored(params.id), fields),
        };
      },
    },
    // A drag: the start or the length changes, the comment stays.
    worklogMove: {
      run: (params) => {
        const worklog = stored(params.id);
        void queueEdit(worklog, moved(worklog, params));
      },
      undoable: (params) => {
        const worklog = stored(params.id);
        const fields = moved(worklog, params);
        const what = params.seconds === undefined ? 'Move' : 'Resize';
        return {
          label: `${what} worklog on ${worklog.issueKey}`,
          done: `${what === 'Move' ? 'Moved' : 'Resized'} worklog on ${worklog.issueKey}`,
          capture: () => {
            const before = stored(params.id).fields;
            return () => void queueEdit(stored(params.id), before);
          },
          apply: () => void queueEdit(stored(params.id), fields),
        };
      },
    },
    worklogDelete: {
      run: ({ id }) => void queueDelete(stored(id).issueKey, id),
      undoable: ({ id }) => {
        const worklog = stored(id);
        const what = `${formatDuration(worklog.fields.seconds)} on ${worklog.issueKey}`;
        let op: number | null = null;
        return {
          label: `Delete ${what}`,
          done: `Deleted ${what}`,
          capture: () =>
            revertOutboxWrite(() => undefined, {
              cancelPending: () => op !== null && deps.outbox.cancel(op),
              // Gone from Jira: log the same time again (a new worklog).
              queueInverse: () =>
                void queueAdd({
                  issueKey: worklog.issueKey,
                  target: `local:${newId()}`,
                  payload: {
                    ...worklog.fields,
                    issueSummary: worklog.issueSummary,
                    epic: worklog.epic,
                    author: deps.me(),
                  },
                }),
            }),
          apply: () => {
            op = queueDelete(worklog.issueKey, worklog.id);
          },
        };
      },
    },
  };
}
