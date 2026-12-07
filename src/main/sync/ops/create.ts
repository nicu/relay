// `issue.create`: an issue made in the app, shown as Jira would have it until
// Jira does. A draft's ops never push (outbox.ts); publishing folds into this.

import { adfMarkdown } from '../../../shared/adf';
import type { IssueStatus } from '../../../shared/data/models';
import type { JiraAccount } from '../../../shared/jira-connection';
import { isDraftIssueKey } from '../../../shared/new-issue';
import type { AdfDoc } from '../../../shared/rich-text';
import { transaction } from '../../db/database';
import type { OutboxOp } from '../../db/outbox';
import { createIssue, findCreated } from '../../jira/issue-create';
import { toJira, type FieldValue } from '../../jira/issue-edits';
import { setField } from './fields';
import { resolveMedia } from './media';
import { renameRelated } from './relations';
import { CLOCK_SKEW, excerpt } from './shared';
import type { KindImpl, OpContext } from './types';

/** An `issue.create` op's payload: the issue as the app shows it until Jira has it. */
export interface IssueCreatePayload {
  projectKey: string;
  type: { id: string; name: string };
  /** Its first status (the project's first To do), until Jira says. */
  status: IssueStatus;
  summary: string;
  description: AdfDoc | null;
  /** Who has it as the app shows it: Jira's default while `automatic`. */
  assignee: JiraAccount | null;
  /**
   * `automatic`: Jira chooses (none is sent, `assignee` only its guess);
   * `unassigned`: nobody, sent as such. Absent: `assignee`, sent when set.
   */
  assigneeChoice?: 'automatic' | 'unassigned';
  reporter: JiraAccount | null;
  epic: { key: string; summary: string } | null;
  /**
   * Other fields, by Jira field id, in the app's shapes: a draft's, set
   * before it was published (folded in, so Jira gets them on creation).
   */
  fields?: Record<string, FieldValue>;
}

export function createKinds(ctx: OpContext): Record<'issue.create', KindImpl> {
  const { db, issues, issueDetails, outbox } = ctx;
  // An issue created in the app: its row, details and lists, as Jira would
  // have them, until Jira does.
  const localIssue = (op: OutboxOp) => {
    const p = op.payload as IssueCreatePayload;
    const person = (who: JiraAccount | null) =>
      who && {
        accountId: who.id,
        displayName: who.name,
        avatarUrls: who.avatarUrl ? { '48x48': who.avatarUrl } : {},
      };
    issues.putRow({
      key: op.target,
      id: op.target,
      project_key: p.projectKey,
      summary: p.summary,
      status_id: p.status.id,
      status_name: p.status.name,
      status_category: p.status.category,
      issue_type: p.type.name,
      parent_key: null,
      parent_summary: null,
      epic_key: p.epic?.key ?? null,
      epic_summary: p.epic?.summary ?? null,
      assignee_id: p.assignee?.id ?? null,
      created_at: op.createdAt,
      updated_at: op.createdAt,
      raw: JSON.stringify({
        key: op.target,
        fields: {
          summary: p.summary,
          project: { key: p.projectKey },
          issuetype: p.type,
          status: {
            id: p.status.id,
            name: p.status.name,
            statusCategory: { key: p.status.category },
          },
          assignee: person(p.assignee),
          reporter: person(p.reporter),
          ...(p.epic
            ? {
                parent: {
                  key: p.epic.key,
                  fields: {
                    summary: p.epic.summary,
                    issuetype: { name: 'Epic', hierarchyLevel: 1 },
                  },
                },
              }
            : {}),
        },
      }),
    });
    issueDetails.ensure(
      op.target,
      p.description ? adfMarkdown(p.description) : '',
      p.description,
      op.createdAt,
    );
    for (const [field, value] of Object.entries(p.fields ?? {})) {
      setField(ctx, op.target, field, value);
    }
    // A draft is listed in Drafts until it's published.
    if (isDraftIssueKey(op.target)) issues.joinList('drafts', op.target);
    // Where Jira would list it: My work when it's yours, its epic's page,
    // its project's page.
    if (p.assignee && p.assignee.id === ctx.me()) {
      issues.joinList('assigned', op.target);
      issues.joinList('involved', op.target);
    }
    if (p.epic) issues.joinList(`epic:${p.epic.key}`, op.target);
    issues.joinList(`project:${p.projectKey}`, op.target);
  };
  // Jira has it: everything under the temporary key moves to Jira's.
  const settleIssue = (op: OutboxOp, created: { id: string; key: string }) => {
    transaction(db, () => {
      outbox.remove(op.id);
      issues.rename(op.target, created.key, created.id);
      outbox.renameIssue(op.target, created.key);
      outbox.mapId(op.target, created.key);
      renameRelated(ctx, op.target, created.key);
    });
    ctx.renamed?.(op.target, created.key);
    ctx.changed([created.key]);
    // Its own waiting changes now go under the real key; and Jira's view
    // of it (status, key, created) is read.
    void ctx.refresh(created.key);
    queueMicrotask(() => ctx.kick());
  };

  return {
    'issue.create': {
      label: (op) =>
        `New issue: “${excerpt((op.payload as IssueCreatePayload).summary)}”`,
      apply: (op) => localIssue(op),
      revert: (op) => issues.forget(op.target),
      push: async (client, op) => {
        const p = op.payload as IssueCreatePayload;
        const description = p.description
          ? await resolveMedia(ctx, client, p.description)
          : null;
        settleIssue(
          op,
          await createIssue(client, {
            projectKey: p.projectKey,
            typeId: p.type.id,
            summary: p.summary,
            description,
            assigneeId:
              p.assigneeChoice === 'automatic'
                ? undefined
                : p.assigneeChoice === 'unassigned'
                  ? null
                  : p.assignee?.id,
            epicKey: p.epic?.key,
            fields: Object.fromEntries(
              Object.entries(p.fields ?? {}).map(([field, value]) => [
                field,
                toJira(field, value),
              ]),
            ),
          }),
        );
      },
      adopt: async (client, op) => {
        const p = op.payload as IssueCreatePayload;
        const found = await findCreated(
          client,
          p.projectKey,
          p.summary,
          op.createdAt - CLOCK_SKEW,
        );
        if (found) settleIssue(op, { id: found.id, key: found.key });
        return !!found;
      },
    },
  };
}
