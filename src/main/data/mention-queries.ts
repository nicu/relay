// Backlinks (query `issueMentions`, docs/plans/notion-obsidian.md § 1): the
// stored places naming an issue's key (db/mentions.ts), each with an
// excerpt and whether its issue is linked. The issue rail's Connections
// and MCP's `get_mentions` read it.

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
}): MentionQueries {
  return {
    issueMentions: ({ key }) => {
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
      return { data: stored, syncedAt: null };
    },
  };
}
