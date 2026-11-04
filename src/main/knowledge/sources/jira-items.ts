// Jira's JSON (REST v3, jira/knowledge.ts) as product knowledge's log items
// (shared/knowledge/types.ts). Pure: the same Jira data always gives the same
// items, byte for byte, so the log only grows when Jira changed.

import { byCodeUnits } from '../../../shared/knowledge/hash';
import type {
  IdentityRef,
  ItemOf,
  JiraChangelogContent,
  SourceItem,
  StatusCategory,
} from '../../../shared/knowledge/types';
import type { CommentDto } from '../../jira/issue-details';
import type {
  ComponentDto,
  CompleteIssueDto,
  HistoryDto,
  KnowledgeIssueDto,
  UserDto,
  VersionDto,
} from '../../jira/knowledge';

type ChangelogField = JiraChangelogContent['entries'][number]['field'];

/** The changelog fields knowledge follows, by the name Jira's changelog gives them. */
const FOLLOWED: ReadonlySet<string> = new Set<ChangelogField>([
  'status',
  'resolution',
  'Fix Version',
  'Component',
  'labels',
]);

const CATEGORIES: Record<string, StatusCategory> = {
  new: 'new',
  indeterminate: 'indeterminate',
  done: 'done',
};

const time = (value: string | Date | undefined) => {
  const at = value ? Date.parse(String(value)) : NaN;
  return Number.isNaN(at) ? 0 : at;
};

/** Names, in one order whatever order Jira lists them in. */
const names = (list: { name?: string }[] | undefined) =>
  (list ?? [])
    .map((one) => one.name)
    .filter((name): name is string => !!name)
    .sort(byCodeUnits);

/** A Jira user as the log names them; null without an account id. */
export function identityOf(
  user: UserDto | null | undefined,
): IdentityRef | null {
  if (!user?.accountId) return null;
  return {
    kind: 'jira',
    value: user.accountId,
    ...(user.displayName ? { name: user.displayName } : {}),
  };
}

/** An issue: its fields and description (ADF); authored by its reporter. */
export function toIssueItem(
  dto: KnowledgeIssueDto,
): ItemOf<'jira.issue'> | null {
  const key = dto.key;
  if (!key) return null;
  const fields = dto.fields ?? {};
  return {
    id: `jira:${key}`,
    source: 'jira',
    kind: 'jira.issue',
    occurredAt: time(fields.updated),
    author: identityOf(fields.reporter),
    content: {
      key,
      project: fields.project?.key ?? key.split('-')[0],
      summary: fields.summary ?? '',
      issueType: fields.issuetype?.name ?? 'Issue',
      status: {
        name: fields.status?.name ?? 'Unknown',
        category:
          CATEGORIES[fields.status?.statusCategory?.key ?? ''] ??
          'indeterminate',
      },
      resolution: fields.resolution?.name ?? null,
      fixVersions: names(fields.fixVersions),
      components: names(fields.components),
      labels: [...(fields.labels ?? [])].sort(byCodeUnits),
      epicKey: fields.parent?.key ?? null,
      description: fields.description ?? null,
    },
  };
}

/** A comment: its body (ADF) as of its last edit. */
export function toCommentItem(
  issueKey: string,
  dto: CommentDto,
): ItemOf<'jira.comment'> | null {
  if (!dto.id) return null;
  return {
    id: `jira:${issueKey}#comment/${dto.id}`,
    source: 'jira',
    kind: 'jira.comment',
    occurredAt: time(dto.updated) || time(dto.created),
    author: identityOf(dto.author),
    content: { issueKey, body: dto.body ?? null },
  };
}

/** Jira's history ids are numbers; compared as such, else as text. */
const byHistoryId = (a: string, b: string) =>
  /^\d+$/.test(a) && /^\d+$/.test(b)
    ? Number(a) - Number(b)
    : byCodeUnits(a, b);

/**
 * An issue's changes to the followed fields, oldest first (a history's own
 * items in Jira's order); null when it has none.
 */
export function toChangelogItem(
  issueKey: string,
  histories: readonly HistoryDto[],
): ItemOf<'jira.changelog'> | null {
  const entries: JiraChangelogContent['entries'] = [];
  const ordered = histories
    .filter((history) => history.id)
    .sort(
      (a, b) =>
        time(a.created) - time(b.created) ||
        byHistoryId(a.id ?? '', b.id ?? ''),
    );
  for (const history of ordered) {
    for (const item of history.items ?? []) {
      if (!item.field || !FOLLOWED.has(item.field)) continue;
      entries.push({
        id: history.id ?? '',
        at: time(history.created),
        author: identityOf(history.author),
        field: item.field as ChangelogField,
        from: item.fromString ?? null,
        to: item.toString ?? null,
      });
    }
  }
  if (entries.length === 0) return null;
  return {
    id: `jira:${issueKey}#changelog`,
    source: 'jira',
    kind: 'jira.changelog',
    occurredAt: Math.max(...entries.map((entry) => entry.at)),
    author: null,
    content: { issueKey, entries },
  };
}

/**
 * An issue with its comments and changelog, as one set: they go in the log
 * together or not at all. Empty for a payload missing its key.
 */
export function issueItems(dto: CompleteIssueDto): SourceItem[] {
  const issue = toIssueItem(dto.issue);
  if (!issue) return [];
  const key = issue.content.key;
  const items: SourceItem[] = [issue];
  for (const comment of dto.comments) {
    const item = toCommentItem(key, comment);
    if (item) items.push(item);
  }
  const changelog = toChangelogItem(key, dto.histories);
  if (changelog) items.push(changelog);
  return items;
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** A version, released or not, archived or not; it happened on its release date. */
export function toVersionItem(
  project: string,
  dto: VersionDto,
): ItemOf<'jira.version'> | null {
  if (!dto.name) return null;
  const releaseDate =
    dto.releaseDate && DATE.test(dto.releaseDate) ? dto.releaseDate : null;
  return {
    id: `jira:version/${project}/${dto.name}`,
    source: 'jira',
    kind: 'jira.version',
    occurredAt: releaseDate ? time(`${releaseDate}T00:00:00Z`) : 0,
    author: null,
    content: {
      project,
      name: dto.name,
      releaseDate,
      released: dto.released ?? false,
    },
  };
}

/** A component and its lead. */
export function toComponentItem(
  project: string,
  dto: ComponentDto,
): ItemOf<'jira.component'> | null {
  if (!dto.name) return null;
  return {
    id: `jira:component/${project}/${dto.name}`,
    source: 'jira',
    kind: 'jira.component',
    occurredAt: 0,
    author: null,
    content: { project, name: dto.name, lead: identityOf(dto.lead) },
  };
}
