// Rich-text field reads (queries `issueRichFields`, `richTextFields`): the
// Paragraph fields on an issue's edit screen with their values, and the
// site's (docs/data-layer.md › Rich-text fields). Skills read them through
// the same queries; drafts write them with `issueSetField` and the field's id.

import { topics } from '../../shared/data/topics';
import type { SyncMarkers } from '../../shared/data/outbox';
import type { RichTextField } from '../../shared/rich-fields';
import type { IssueDetailsRepository } from '../db/issue-details';
import { issueRichFieldsOf } from '../db/issue-fields';
import type { SyncStateRepository } from '../db/sync-state';
import type { Queries } from './queries';

export type FieldQueries = Pick<Queries, 'issueRichFields' | 'richTextFields'>;

export function createFieldQueries(deps: {
  issueDetails: Pick<IssueDetailsRepository, 'richFields' | 'details'>;
  syncState: Pick<SyncStateRepository, 'get'>;
  /** The site's rich-text fields, once looked up. */
  richTextFields: () => RichTextField[];
  /** Changes not in Jira yet, by issue: a field's sync marker. */
  outbox: { markers(key: string): Map<string, SyncMarkers> };
}): FieldQueries {
  const { issueDetails, syncState, richTextFields, outbox } = deps;
  return {
    // The issue's read: its details' time.
    issueRichFields: ({ key }) => {
      const stored = issueDetails.richFields(key);
      return {
        data: stored
          ? issueRichFieldsOf(stored, richTextFields(), outbox.markers(key))
          : [],
        syncedAt: issueDetails.details(key)?.syncedAt ?? null,
      };
    },
    richTextFields: () => ({
      data: richTextFields(),
      syncedAt: syncState.get(topics.settings()).lastSyncedAt,
    }),
  };
}
