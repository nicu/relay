import { noChoices } from '../../../shared/field-choices';
import { priorityLevel } from '../../../shared/workflow';
import { readIssueFields } from '../../data/useIssueDetails';
import { runCommand } from '../useCommands';
import { dotLead } from '../../view-models/menuLeads';
import { note, type FieldMenu, type SetField } from './fieldMenu';

/**
 * The site's priorities, else those the issue carries.
 * `many` (`3 issues`): the menu of a selection, read from this one issue
 * and set on all of them by `setField`, so no row is checked.
 */
export async function priorityMenu(
  key: string,
  setField: SetField,
  many?: string,
): Promise<FieldMenu | null> {
  const [details, choices] = await Promise.all([
    readIssueFields(key),
    runCommand('issues.priorities', undefined),
  ]);
  if (!details) return null;
  const list = choices ?? details.priorityChoices;
  return {
    entries: [
      ...list.map((choice) => {
        const level = priorityLevel(choice.name);
        return {
          label: choice.name,
          lead: level ? dotLead({ priority: level }) : undefined,
          checked: !many && choice.name === details.priority,
          run: () =>
            void setField({ key, field: 'priority', value: choice.id }),
        };
      }),
      ...(list.length === 0
        ? [note(noChoices('priorities', navigator.onLine))]
        : []),
    ],
    options: { label: `Priority of ${many ?? key}` },
  };
}
