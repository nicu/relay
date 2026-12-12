import { iconLead } from '../../view-models/menuLeads';
import { noChoices, sprintLabel } from '../../../shared/field-choices';
import { readIssueFields } from '../../data/useIssueDetails';
import { runCommand } from '../useCommands';
import { note, noneRow, type FieldMenu, type SetField } from './fieldMenu';

/**
 * The project's open sprints (active first), then the backlog.
 * `many` (`3 issues`): the menu of a selection, read from this one issue
 * and set on all of them by `setField`, so no row is checked.
 */
export async function sprintMenu(
  key: string,
  setField: SetField,
  many?: string,
): Promise<FieldMenu | null> {
  const [details, choices] = await Promise.all([
    readIssueFields(key),
    runCommand('issues.sprintChoices', { key }),
  ]);
  if (!details?.canSprint) return null;
  const sprints = choices?.sprints ?? [];
  return {
    entries: [
      ...sprints.map((choice) => ({
        label: sprintLabel(choice),
        lead: iconLead('clock'),
        checked: !many && choice.name === details.sprint,
        run: () => void setField({ key, field: 'sprint', value: choice.id }),
      })),
      ...(sprints.length === 0
        ? [note(noChoices('sprints', navigator.onLine))]
        : []),
      { separator: true },
      noneRow(
        'Backlog',
        !many && !details.sprint,
        () => void setField({ key, field: 'sprint', value: null }),
      ),
    ],
    options: { label: `Sprint of ${many ?? key}` },
  };
}
