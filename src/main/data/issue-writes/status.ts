// A status or assignee change is undone by queueing the value it replaced,
// which merges into the op while it waits and follows it to Jira once pushed.

import type { MutationParams } from '../../../shared/data/mutations';
import type { AssignPayload, TransitionPayload } from '../../sync/ops/status';
import type { IssueMutations, IssueWriteContext } from './context';

export function statusMutations(
  deps: IssueWriteContext,
): Pick<IssueMutations, 'issueTransition' | 'issueAssign'> {
  // The issue's status and assignee as stored now, for undo to put back.
  const currentStatus = (key: string): TransitionPayload | null => {
    const row = deps.issues.row(key);
    return row
      ? {
          id: row.status_id,
          name: row.status_name,
          category: row.status_category,
        }
      : null;
  };
  const currentAssignee = (key: string): AssignPayload => {
    const found = deps.issues.withRaw(key);
    const fields = (found?.raw as { fields?: { assignee?: unknown } } | null)
      ?.fields;
    const person = fields?.assignee as
      | {
          accountId?: string;
          displayName?: string;
          avatarUrls?: Record<string, string>;
        }
      | null
      | undefined;
    return person?.accountId
      ? {
          id: person.accountId,
          name: person.displayName ?? person.accountId,
          avatarUrl: person.avatarUrls?.['48x48'],
        }
      : null;
  };
  const queueStatus = (key: string, status: TransitionPayload) =>
    deps.outbox.enqueue({
      issueKey: key,
      kind: 'transition',
      target: 'status',
      payload: status,
      base: currentStatus(key),
      origin: 'app',
    });
  const queueAssignee = (key: string, person: AssignPayload) =>
    deps.outbox.enqueue({
      issueKey: key,
      kind: 'assign',
      target: 'assignee',
      payload: person,
      base: currentAssignee(key),
      origin: 'app',
    });
  // The move's target, with what its screen asked for (sent with it).
  const transition = ({
    key,
    statusId,
    fields,
    worklog,
    via,
  }: MutationParams<'issueTransition'>) => {
    const issueKey = key.trim().toUpperCase();
    if (!deps.issues.row(issueKey))
      throw new Error(`${issueKey} isn’t stored.`);
    const known = deps.statusOf(issueKey, statusId);
    if (!known) throw new Error('That status isn’t known for this issue.');
    const status: TransitionPayload = {
      ...known,
      ...(fields?.length ? { fields } : {}),
      ...(worklog?.seconds ? { worklog } : {}),
      ...(via?.length ? { via } : {}),
    };
    return { issueKey, status };
  };
  // Who it goes to, named from the start: you, who the caller picked, who
  // the app has seen, else just the id (Jira's answer names them).
  const assignee = ({
    key,
    accountId,
    person: picked,
  }: MutationParams<'issueAssign'>) => {
    const issueKey = key.trim().toUpperCase();
    if (!deps.issues.row(issueKey))
      throw new Error(`${issueKey} isn’t stored.`);
    const me = deps.me();
    const who = (): AssignPayload => {
      if (accountId === null) return null;
      if (me?.id === accountId) return me;
      if (picked) return { id: accountId, ...picked };
      return deps.person(accountId) ?? { id: accountId, name: accountId };
    };
    return { issueKey, person: who() };
  };

  return {
    issueTransition: {
      run: (params) => {
        const { issueKey, status } = transition(params);
        queueStatus(issueKey, status);
      },
      undoable: (params) => {
        const { issueKey, status } = transition(params);
        if (currentStatus(issueKey)?.id === status.id) return null;
        return {
          // Undo moves it back; time logged with it stays logged.
          label: `Move ${issueKey} to ${status.name}`,
          done: `Moved ${issueKey} to ${status.name}`,
          capture: () => {
            const before = currentStatus(issueKey);
            return () => {
              if (before) queueStatus(issueKey, before);
            };
          },
          apply: () => void queueStatus(issueKey, status),
        };
      },
    },
    issueAssign: {
      run: (params) => {
        const { issueKey, person } = assignee(params);
        queueAssignee(issueKey, person);
      },
      undoable: (params) => {
        const { issueKey, person } = assignee(params);
        if ((currentAssignee(issueKey)?.id ?? null) === (person?.id ?? null))
          return null;
        const [label, done] = person
          ? [
              `Assign ${issueKey} to ${person.name}`,
              `Assigned ${issueKey} to ${person.name}`,
            ]
          : [`Unassign ${issueKey}`, `Unassigned ${issueKey}`];
        return {
          label,
          done,
          capture: () => {
            const before = currentAssignee(issueKey);
            return () => void queueAssignee(issueKey, before);
          },
          apply: () => void queueAssignee(issueKey, person),
        };
      },
    },
  };
}
