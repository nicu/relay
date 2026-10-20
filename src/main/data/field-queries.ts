// Rich-text field reads (queries `issueRichFields`, `richTextFields`): the
// Paragraph fields on an issue's edit screen with their values, and the
// site's (docs/data-layer.md › Rich-text fields). Recipes read them through
// the same queries; drafts write them with `issueSetField` and the field's id.

import { topics } from '../../shared/data/topics';
import { issueRichFieldsOf } from '../db/issue-fields';
import type { IssueData } from '../features/issues';
import type { Outbox } from '../sync/outbox';
import type { Queries } from './queries';

export type FieldQueries = Pick<Queries, 'issueRichFields' | 'richTextFields'>;

export function createFieldQueries(deps: {
  data: IssueData;
  outbox: Pick<Outbox, 'markers'>;
}): FieldQueries {
  const { data } = deps;
  return {
    issueRichFields: ({ key }) => {
      const stored = data.issueDetails.richFields(key);
      return {
        data: stored
          ? issueRichFieldsOf(
              stored,
              data.richTextFields(),
              deps.outbox.markers(key),
            )
          : [],
        syncedAt: data.issueDetails.details(key)?.syncedAt ?? null,
      };
    },
    richTextFields: () => ({
      data: data.richTextFields(),
      syncedAt: data.syncState.get(topics.settings()).lastSyncedAt,
    }),
  };
}
