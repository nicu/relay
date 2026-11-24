// `worklog.add`, `worklog.edit` and `worklog.delete`: a worklog keeps a row on
// its week and one on its issue's Worklogs tab.

import { isApiError } from 'jira.js';
import { isoDate, startOfWeek } from '../../../shared/calendar';
import { topics } from '../../../shared/data/topics';
import type { JiraAccount } from '../../../shared/jira-connection';
import { transaction } from '../../db/database';
import type { IssueWorklogRow } from '../../db/issue-details';
import type { OutboxOp } from '../../db/outbox';
import type { WorklogRow } from '../../db/worklogs';
import {
  addWorklog,
  deleteWorklog,
  updateWorklog,
  worklogsSince,
  type WorklogFields,
} from '../../jira/worklog-writes';
import type { WorklogDto } from '../../jira/worklogs';
import type { KindImpl, OpContext } from './types';
import { formatDuration } from '../../../shared/format';

/** A worklog the app is logging: what its local row shows until Jira has it. */
export interface WorklogAddPayload extends WorklogFields {
  issueSummary: string;
  epic: { key: string; summary: string } | null;
  /** Who logs it: the user, as the issue's Worklogs tab shows them. */
  author?: JiraAccount | null;
}

/**
 * A deleted worklog as stored before: its Week row and its issue's row
 * (either may be absent: a week never synced, details never read).
 */
export interface WorklogDeleteBase {
  row: WorklogRow | null;
  issueRow: IssueWorklogRow | null;
}

/** Two worklog values are the same change. */
export const sameFields = (a: WorklogFields, b: WorklogFields | null) =>
  !!b &&
  a.startedAt === b.startedAt &&
  a.seconds === b.seconds &&
  (a.comment?.trim() || null) === (b.comment?.trim() || null);

/** The week (local Monday) a worklog started in, which keeps its row. */
export const worklogWeek = (startedAt: number) =>
  startOfWeek(isoDate(new Date(startedAt)));

/** A worklog's local row. */
const localWorklog = (op: OutboxOp): WorklogRow => {
  const payload = op.payload as WorklogAddPayload;
  return {
    id: op.target,
    week: worklogWeek(payload.startedAt),
    issue_key: op.issueKey,
    issue_summary: payload.issueSummary,
    epic_key: payload.epic?.key ?? null,
    epic_summary: payload.epic?.summary ?? null,
    started_at: payload.startedAt,
    seconds: payload.seconds,
    comment: payload.comment?.trim() || null,
    raw: '{}',
  };
};

/** The same worklog on the issue's Worklogs tab. */
const localIssueWorklog = (op: OutboxOp): IssueWorklogRow => {
  const payload = op.payload as WorklogAddPayload;
  return {
    id: op.target,
    issue_key: op.issueKey,
    author_id: payload.author?.id ?? null,
    author_name: payload.author?.name ?? null,
    author_avatar: payload.author?.avatarUrl ?? null,
    started_at: payload.startedAt,
    seconds: payload.seconds,
    comment: payload.comment?.trim() || null,
  };
};

const weekTopics = (fields: unknown) => {
  const at = (fields as { startedAt?: number } | null)?.startedAt;
  return at === undefined ? [] : [topics.worklogs(worklogWeek(at))];
};

export function worklogKinds(
  ctx: OpContext,
): Record<'worklog.add' | 'worklog.edit' | 'worklog.delete', KindImpl> {
  const { db, issueDetails, outbox, worklogs } = ctx;
  const putWorklog = (op: OutboxOp) => {
    worklogs.put(localWorklog(op));
    issueDetails.putWorklog(localIssueWorklog(op));
  };
  const removeWorklog = (id: string) => {
    worklogs.remove(id);
    issueDetails.removeWorklog(id);
  };
  const editWorklog = (id: string, fields: WorklogFields) => {
    const comment = fields.comment?.trim() || null;
    const row = worklogs.row(id);
    if (row) {
      worklogs.put({
        ...row,
        week: worklogWeek(fields.startedAt),
        started_at: fields.startedAt,
        seconds: fields.seconds,
        comment,
      });
    }
    const issueRow = issueDetails.worklogRow(id);
    if (issueRow) {
      issueDetails.putWorklog({
        ...issueRow,
        started_at: fields.startedAt,
        seconds: fields.seconds,
        comment,
      });
    }
  };
  // Jira has it: its row (by Jira's id) replaces the local one.
  const settleWorklog = (op: OutboxOp, dto: WorklogDto) =>
    transaction(db, () => {
      if (!dto.id) throw new Error('Jira took the worklog but returned no id.');
      const local = localWorklog(op);
      const started = dto.started ? new Date(dto.started).getTime() : NaN;
      const startedAt = Number.isNaN(started) ? local.started_at : started;
      const seconds = dto.timeSpentSeconds ?? local.seconds;
      removeWorklog(op.target);
      worklogs.put({
        ...local,
        id: dto.id,
        started_at: startedAt,
        seconds,
        raw: JSON.stringify(dto),
      });
      issueDetails.putWorklog({
        ...localIssueWorklog(op),
        id: dto.id,
        started_at: startedAt,
        seconds,
      });
      outbox.mapId(op.target, dto.id);
      outbox.remove(op.id);
      outbox.retarget(op.issueKey, op.target, dto.id);
      ctx.reapplyWorklogs();
    });

  return {
    'worklog.add': {
      label: (op) =>
        `Logged ${formatDuration((op.payload as WorklogAddPayload).seconds)}`,
      topics: (op) => weekTopics(op.payload),
      apply: (op) => putWorklog(op),
      revert: (op) => removeWorklog(op.target),
      push: async (client, op) => {
        const payload = op.payload as WorklogAddPayload;
        const dto = await addWorklog(client, op.issueKey, payload);
        settleWorklog(op, dto);
      },
      adopt: async (client, op) => {
        const payload = op.payload as WorklogAddPayload;
        const me = ctx.me();
        const found = (
          await worklogsSince(client, op.issueKey, payload.startedAt - 60_000)
        ).find(
          (dto) =>
            (!me || dto.author?.accountId === me) &&
            dto.timeSpentSeconds === payload.seconds &&
            Math.abs(new Date(dto.started ?? 0).getTime() - payload.startedAt) <
              60_000,
        );
        if (found) settleWorklog(op, found);
        return !!found;
      },
    },
    'worklog.edit': {
      label: (op) =>
        `Worklog changed to ${formatDuration((op.payload as WorklogFields).seconds)}`,
      topics: (op) => [...weekTopics(op.payload), ...weekTopics(op.base)],
      apply: (op) => editWorklog(op.target, op.payload as WorklogFields),
      revert: (op) =>
        op.base && editWorklog(op.target, op.base as WorklogFields),
      push: async (client, op) => {
        await updateWorklog(
          client,
          op.issueKey,
          op.target,
          op.payload as WorklogFields,
        );
        outbox.remove(op.id);
      },
    },
    'worklog.delete': {
      label: () => 'Worklog deleted',
      topics: (op) => {
        const row = (op.base as WorklogDeleteBase | null)?.row;
        return row ? [topics.worklogs(row.week)] : [];
      },
      apply: (op) => removeWorklog(op.target),
      revert: (op) => {
        const base = op.base as WorklogDeleteBase | null;
        if (base?.row) worklogs.put({ ...base.row, id: op.target });
        if (base?.issueRow)
          issueDetails.putWorklog({ ...base.issueRow, id: op.target });
      },
      push: async (client, op) => {
        try {
          await deleteWorklog(client, op.issueKey, op.target);
        } catch (error) {
          // Already gone is what we wanted.
          if (!(isApiError(error) && error.status === 404)) throw error;
        }
        outbox.remove(op.id);
      },
    },
  };
}
