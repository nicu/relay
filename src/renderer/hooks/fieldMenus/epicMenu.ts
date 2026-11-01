import { readIssueFields } from '../../data/useIssueDetails';
import { issueMenuEntry } from '../useIssueCandidates';
import { noneRow, type FieldMenu, type SetField } from './fieldMenu';

/** The epics it can join, then No Epic. */
export async function epicMenu(
  key: string,
  setField: SetField,
): Promise<FieldMenu | null> {
  const details = await readIssueFields(key);
  if (!details || details.epicChoices.length === 0) return null;
  const current = details.issue.epic?.key;
  return {
    entries: [
      ...details.epicChoices.map((choice) =>
        issueMenuEntry(
          { ...choice, type: 'Epic' },
          () => void setField({ key, field: 'epic', value: choice.key }),
          choice.key === current,
        ),
      ),
      { separator: true },
      noneRow(
        'No Epic',
        !current,
        () => void setField({ key, field: 'epic', value: null }),
      ),
    ],
    options: { label: `Epic of ${key}` },
  };
}
