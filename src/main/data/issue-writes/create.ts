// New issues and drafts: made under a key of the app's, in Jira once the
// outbox creates them.

import { plural } from '../../../shared/format';
import { isDraftIssueKey, isLocalIssueKey } from '../../../shared/new-issue';
import type { FieldValue } from '../../jira/issue-edits';
import type { IssueCreatePayload } from '../../sync/ops/create';
import {
  richText,
  type IssueMutations,
  type IssueWriteContext,
} from './context';

/** What an undo step calls the drafts or new issues it discards. */
function discardedName(deps: IssueWriteContext, keys: string[]) {
  if (keys.length > 1) return `${keys.length} drafts`;
  const [key] = keys;
  const title = `“${deps.issues.byKeys(keys).get(key)?.summary ?? 'Untitled'}”`;
  if (isDraftIssueKey(key)) return `draft ${title}`;
  const others = deps.outbox
    .opsOf(key)
    .filter((op) => op.kind !== 'issue.create');
  if (others.length === 0) return `new issue ${title}`;
  const comments = others.every((op) => op.kind === 'comment.add');
  return `new issue ${title} and ${plural(others.length, comments ? 'comment' : 'change')}`;
}

export const creationMutations = (
  deps: IssueWriteContext,
): Pick<
  IssueMutations,
  'issueCreate' | 'issueDraftPublish' | 'issueDraftDiscard'
> => ({
  // Not undoable: once Jira has it, an issue isn't taken back from here.
  // While it waits, the list of changes can discard it.
  issueCreate: {
    run: (params) => {
      if (!isLocalIssueKey(params.key)) {
        throw new Error('Not a new issue key.');
      }
      const summary = params.summary.replace(/\s+/g, ' ').trim();
      if (!summary) throw new Error('A new issue needs a title.');
      const projectKey = params.projectKey.trim().toUpperCase();
      const description =
        params.description === undefined || params.description === null
          ? null
          : (richText(params.description)?.adf ?? null);
      const epicKey = params.epicKey?.trim().toUpperCase() || null;
      const epic = epicKey ? deps.issues.byKeys([epicKey]).get(epicKey) : null;
      const me = deps.me();
      // Named, nobody, or Jira's to choose: shown as its default till then.
      // `null` is Unassigned: only a missing assignee is Jira's to choose.
      const choice = params.assignToMe
        ? me
        : params.assignee === undefined
          ? 'automatic'
          : params.assignee;
      const automatic = choice === 'automatic';
      const fields: Record<string, FieldValue> = {};
      if (params.priorityId) {
        const priority = deps
          .priorities()
          .find((one) => one.id === params.priorityId);
        if (priority) fields.priority = priority;
      }
      const labels = [
        ...new Set(
          (params.labels ?? [])
            .map((label) => label.trim().replace(/\s+/g, '-'))
            .filter(Boolean),
        ),
      ];
      if (labels.length > 0) fields.labels = labels;
      const versions = deps
        .versions(projectKey)
        .filter((one) => params.fixVersionIds?.includes(one.versionId));
      if (versions.length > 0) fields.fixVersions = versions;
      const payload: IssueCreatePayload = {
        projectKey,
        type: params.type,
        status: deps.firstStatus(projectKey),
        summary: summary.slice(0, 255),
        description,
        assignee: automatic
          ? (deps.defaultAssignee?.(projectKey) ?? null)
          : choice,
        assigneeChoice: automatic
          ? 'automatic'
          : choice === null
            ? 'unassigned'
            : undefined,
        reporter: me,
        epic: epicKey
          ? { key: epicKey, summary: epic?.summary ?? epicKey }
          : null,
        ...(Object.keys(fields).length > 0 ? { fields } : {}),
      };
      deps.outbox.enqueue({
        issueKey: params.key,
        kind: 'issue.create',
        target: params.key,
        payload,
        base: null,
        origin: 'app',
      });
    },
  },
  // Once queued for Jira, a published draft is a new issue like any.
  issueDraftPublish: {
    run: ({ keys }) => {
      if (deps.outbox.publishDrafts(keys).length === 0) {
        throw new Error('No draft to publish.');
      }
    },
  },
  issueDraftDiscard: {
    run: ({ keys }) => void deps.outbox.discardDrafts(keys),
    undoable: ({ keys }) => {
      const drafts = keys.filter(isLocalIssueKey);
      if (drafts.length === 0) return null;
      const name = discardedName(deps, drafts);
      let ops: ReturnType<typeof deps.outbox.discardDrafts> = [];
      return {
        label: `Discard ${name}`,
        done: `Discarded ${name}`,
        capture: () => () => deps.outbox.restoreDrafts(ops),
        apply: () => {
          ops = deps.outbox.discardDrafts(drafts);
        },
        afterUndo:
          drafts.length === 1
            ? { id: 'issues.open', params: { key: drafts[0], reveal: true } }
            : undefined,
      };
    },
  },
});
