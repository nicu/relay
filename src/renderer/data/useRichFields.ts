import type { IssueRichField, RichTextField } from '../../shared/rich-fields';
import { useDataQuery, type ReadResult } from './useDataQuery';
import { NO_PARAMS } from '../../shared/data/params';

/** The rich-text fields on the issue's edit screen, with their values. */
export function useIssueRichFields(key: string): ReadResult<IssueRichField[]> {
  return useDataQuery('issueRichFields', { key });
}

/** The site's rich-text custom fields (a skill's target picker). */
export function useRichTextFields(): ReadResult<RichTextField[]> {
  return useDataQuery('richTextFields', NO_PARAMS);
}
