import {
  noChoices,
  toggledId,
  versionIds,
} from '../../../shared/field-choices';
import { readIssueFields } from '../../data/useIssueDetails';
import { runCommand } from '../useCommands';
import { note, noneRow, type FieldMenu, type SetField } from './fieldMenu';

/**
 * The project's versions as a checklist (unreleased ones, and any its issues
 * have): a pick adds or removes one.
 */
export async function fixVersionsMenu(
  key: string,
  setField: SetField,
): Promise<FieldMenu | null> {
  const [details, choices] = await Promise.all([
    readIssueFields(key),
    runCommand('issues.versionChoices', { key }),
  ]);
  if (!details) return null;
  const known = choices?.versions ?? [];
  const ids = versionIds(details.fixVersions, known);
  return {
    entries: [
      ...known.map((version) => ({
        label: version.name,
        checked: ids.includes(version.id),
        run: () =>
          void setField({
            key,
            field: 'fixVersions',
            value: toggledId(ids, version.id),
          }),
      })),
      ...(known.length === 0
        ? [note(noChoices('versions', navigator.onLine))]
        : []),
      { separator: true },
      noneRow(
        'None',
        ids.length === 0,
        () => void setField({ key, field: 'fixVersions', value: [] }),
      ),
    ],
    options: { label: `Fix versions of ${key}` },
  };
}
