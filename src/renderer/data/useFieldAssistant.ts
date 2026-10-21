import type { IssueFieldAssistant } from '../../shared/field-suggestions';
import { useDataQuery, type ReadResult } from './useDataQuery';

/**
 * The Assistant's work on the issue's text fields: each tab's waiting
 * suggestion, the Activity entries, each field's origin line.
 */
export function useIssueFieldAssistant(
  key: string,
): ReadResult<IssueFieldAssistant> {
  return useDataQuery('issueFieldAssistant', { key });
}
