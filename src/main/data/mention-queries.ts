// Backlinks (query `issueMentions`, docs/plans/notion-obsidian.md § 1): the
// stored places naming an issue's key (db/mentions.ts), each with an
// excerpt and whether its issue is linked, then the commits product
// knowledge links to it. The issue rail's Mentioned in and MCP's
// `get_mentions` read it.

import type { Snapshot } from '../../shared/data/models';
import { topics } from '../../shared/data/topics';
import type { IssueCode } from '../../shared/knowledge/api';
import { mentionExcerpt, type IssueMention } from '../../shared/mentions';
import type { RichTextField } from '../../shared/rich-fields';
import type { MentionRepository, StoredMention } from '../db/mentions';
import type { Queries } from './queries';

export type MentionQueries = Pick<Queries, 'issueMentions'>;

/** What a stored place is called. */
function labelOf(
  mention: StoredMention,
  fields: readonly RichTextField[],
): string {
  switch (mention.kind) {
    case 'description':
      return 'Description';
    case 'comment':
      return mention.author ? `Comment by ${mention.author}` : 'Comment';
    case 'field':
      return (
        mention.fieldName ??
        fields.find((field) => field.id === mention.sourceId)?.name ??
        'Field'
      );
  }
}

export function createMentionQueries(deps: {
  mentions: Pick<MentionRepository, 'of'>;
  /** The site's rich-text fields, to name a field the edit screen doesn't. */
  richTextFields: () => RichTextField[];
  /** Product knowledge's commits naming the key (`knowledgeIssueCode`). */
  issueCode: (key: string) => Promise<Snapshot<IssueCode | null>>;
}): MentionQueries {
  return {
    issueMentions: async ({ key }) => {
      const fields = deps.richTextFields();
      const stored = deps.mentions.of(key).map((mention): IssueMention => ({
        key,
        source: mention.kind,
        sourceId: mention.sourceId,
        issue: {
          key: mention.issue.key,
          summary: mention.issue.summary,
          status: mention.issue.status,
          type: mention.issue.type,
          ...(mention.issue.epic && { epic: mention.issue.epic }),
        },
        label: labelOf(mention, fields),
        excerpt: mentionExcerpt(mention.text, key),
        ...(mention.at !== null && { at: mention.at }),
        linked: mention.linked,
      }));
      // Knowledge not running or not read yet: the issues' places alone.
      const code = await deps.issueCode(key).catch(() => null);
      const commits = (code?.data?.commits ?? []).map(
        (commit): IssueMention => ({
          key,
          source: 'commit',
          sourceId: `${commit.repo}@${commit.sha}`,
          label: commit.subject,
          excerpt: mentionExcerpt(commit.subject, key),
          at: commit.at,
          linked: true,
          commit: { repo: commit.repo, sha: commit.sha },
        }),
      );
      return {
        data: [...stored, ...commits],
        syncedAt: code?.syncedAt ?? null,
        dependsOn: [topics.knowledge()],
      };
    },
  };
}
