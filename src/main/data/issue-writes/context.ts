// What the issue mutations share (issue-mutations.ts composes them, one file
// per family here).

import type {
  MutationName,
  MutationParams,
} from '../../../shared/data/mutations';
import type { IssueLinkType, IssueStatus } from '../../../shared/data/models';
import type { JiraAccount } from '../../../shared/jira-connection';
import { adfMarkdown } from '../../../shared/adf';
import { markdownAdf } from '../../../shared/markdown-adf';
import type { AdfDoc } from '../../../shared/rich-text';
import type { IssueDetailsRepository } from '../../db/issue-details';
import type { IssueLinkRepository } from '../../db/issue-links';
import type { IssueRepository } from '../../db/issues';
import type { PriorityRef, VersionRef } from '../../jira/issue-edits';
import type { SprintRef } from '../../jira/sprints';
import type { Outbox } from '../../sync/outbox';
import type { PendingFileStore } from '../../sync/pending-files';
import type { MutationImpl } from '../mutations';

export type IssueMutations = {
  [M in Extract<MutationName, `issue${string}`>]: MutationImpl<
    MutationParams<M>
  >;
};

export interface IssueMutationDeps {
  issues: IssueRepository;
  issueLinks: IssueLinkRepository;
  outbox: Outbox;
  /** The signed-in user, the author of what they write. */
  me: () => JiraAccount | null;
  /** Someone the app has seen, by account id (an assignee's name before Jira answers). */
  person: (id: string) => JiraAccount | null;
  /** A status the issue can be in, by id (its transitions, its project's). */
  statusOf: (key: string, statusId: string) => IssueStatus | null;
  /** A project's first status (its first To do), for an issue just created. */
  firstStatus: (projectKey: string) => IssueStatus;
  /** Who Jira gives a project's new issues to when none is named, as last read. */
  defaultAssignee?: (projectKey: string) => JiraAccount | null;
  /** The site's priorities (the priority field's choices). */
  priorities: () => PriorityRef[];
  /** The site's issue link types, as last read. */
  linkTypes: () => IssueLinkType[];
  /** The story points field the issue uses, once the site's are known. */
  pointsField: (key: string) => string | null;
  /** The site's sprint field, once known. */
  sprintField: () => string | null;
  /** A project's open sprints (the sprint field's choices). */
  sprints: (projectKey: string) => SprintRef[];
  /** The site's "Start date" field, once known. */
  startDateField: () => string | null;
  /** A project's versions the app knows (fix versions' names). */
  versions: (projectKey: string) => VersionRef[];
  issueDetails: Pick<
    IssueDetailsRepository,
    'details' | 'commentRow' | 'richFields' | 'attachmentRow'
  >;
  /** Files added in the app, kept on disk until uploaded. */
  files: Pick<
    PendingFileStore,
    | 'save'
    | 'hold'
    | 'take'
    | 'release'
    | 'keepForUndo'
    | 'restoreFromUndo'
    | 'forgetUndo'
  >;
  now?: () => number;
  newId?: () => string;
}

/** The deps, with the clock and ids settled. */
export type IssueWriteContext = IssueMutationDeps &
  Required<Pick<IssueMutationDeps, 'now' | 'newId'>>;

/**
 * Rich text as the outbox carries it: Jira's ADF (Markdown converted),
 * and the Markdown the local rows show (read back through ADF, so the local
 * row reads like the one Jira returns and the outbox can find it). Null when
 * it says nothing.
 */
export const richText = (body: string | AdfDoc) => {
  const adf = typeof body === 'string' ? markdownAdf(body.trim()) : body;
  const markdown = adfMarkdown(adf);
  return markdown || adf.content.some((node) => node.type !== 'paragraph')
    ? { body: markdown, adf }
    : null;
};
