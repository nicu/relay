// `transition` and `assign`: an issue's status and assignee.

import type { IssueStatus } from '../../../shared/data/models';
import type { JiraAccount } from '../../../shared/jira-connection';
import type { IssueRepository } from '../../db/issues';
import {
  assignIssue,
  transitionTo,
  walkTo,
  type MoveInput,
} from '../../jira/transitions';
import { patchRow } from './shared';
import type { KindImpl, OpContext } from './types';
import { transaction } from '../../db/database';
import { topics } from '../../../shared/data/topics';

/**
 * A `transition` op's payload and base: the status, as the row stores it;
 * the payload also what the move's screen asked for, sent with it.
 */
export type TransitionPayload = IssueStatus &
  MoveInput & {
    /**
     * Several moves away (docs/plans/playbooks.md › Status routes): the
     * statuses passed through on the way, in order; the walk goes from
     * wherever the issue is when pushed.
     */
    via?: IssueStatus[];
  };

/** An `assign` op's payload and base: the assignee, or null for nobody. */
export type AssignPayload = JiraAccount | null;

const setStatus = (
  issues: IssueRepository,
  key: string,
  status: TransitionPayload | null,
) =>
  status &&
  patchRow(issues, key, (row, fields) => {
    row.status_id = status.id;
    row.status_name = status.name;
    row.status_category = status.category;
    fields.status = {
      ...(fields.status as object | undefined),
      id: status.id,
      name: status.name,
      statusCategory: { key: status.category },
    };
  });

const setAssignee = (
  issues: IssueRepository,
  key: string,
  person: AssignPayload,
) =>
  patchRow(issues, key, (row, fields) => {
    row.assignee_id = person?.id ?? null;
    fields.assignee = person
      ? {
          accountId: person.id,
          displayName: person.name,
          avatarUrls: person.avatarUrl ? { '48x48': person.avatarUrl } : {},
        }
      : null;
  });

export const statusKinds = ({
  db,
  issues,
  issueDetails,
  outbox,
  me,
  refresh,
}: OpContext): Record<'transition' | 'assign', KindImpl> => ({
  transition: {
    label: (op) => {
      const from = (op.base as TransitionPayload | null)?.name;
      const to = (op.payload as TransitionPayload).name;
      return from ? `${from} → ${to}` : `Moved to ${to}`;
    },
    apply: (op) =>
      setStatus(issues, op.issueKey, op.payload as TransitionPayload),
    revert: (op) =>
      setStatus(issues, op.issueKey, op.base as TransitionPayload | null),
    push: async (client, op) => {
      // The transition read for the status it leaves: one request.
      const to = op.payload as TransitionPayload;
      const from = (op.base as TransitionPayload | null)?.id;
      const set = issueDetails.transitionSet(op.issueKey);
      const known =
        from && set?.from === from
          ? set.moves.find((move) => move.to.id === to.id)?.transitionId
          : undefined;
      const input = { fields: to.fields, worklog: to.worklog };
      // Several moves away: walked along its route, from where it is.
      if (to.via?.length) {
        await walkTo(
          client,
          op.issueKey,
          [...to.via, { id: to.id, name: to.name }],
          input,
        );
      } else {
        await transitionTo(client, op.issueKey, to, known, input);
      }
      outbox.remove(op.id);
      // Time logged with it is Jira's now: read the issue's worklogs.
      if (to.worklog) void refresh(op.issueKey).catch(() => undefined);
    },
  },
  assign: {
    label: (op) => {
      const person = op.payload as AssignPayload;
      if (!person) return 'Unassigned';
      return person.id === me()
        ? 'Assigned to you'
        : `Assigned to ${person.name}`;
    },
    apply: (op) =>
      setAssignee(issues, op.issueKey, op.payload as AssignPayload),
    revert: (op) => setAssignee(issues, op.issueKey, op.base as AssignPayload),
    // Jira has it: My work holds the user's issues, so it leaves or joins
    // now rather than at the next sync.
    topics: () => [topics.list('assigned')],
    push: async (client, op) => {
      const person = op.payload as AssignPayload;
      await assignIssue(client, op.issueKey, person?.id ?? null);
      transaction(db, () => {
        outbox.remove(op.id);
        if (person?.id === me()) issues.joinList('assigned', op.issueKey);
        else issues.leaveList('assigned', op.issueKey);
      });
    },
  },
});
