import { noChoices } from '../../../shared/field-choices';
import { priorityLevel } from '../../../shared/workflow';
import { readIssueFields } from '../../data/useIssueDetails';
import { runCommand } from '../useCommands';
import { dot, note, type FieldMenu, type SetField } from './fieldMenu';

/** The site's priorities, else those the issue carries. */
export async function priorityMenu(
  key: string,
  setField: SetField,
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
          lead: level ? dot({ priority: level }) : undefined,
          checked: choice.name === details.priority,
          run: () =>
            void setField({ key, field: 'priority', value: choice.id }),
        };
      }),
      ...(list.length === 0
        ? [note(noChoices('priorities', navigator.onLine))]
        : []),
    ],
    options: { label: `Priority of ${key}` },
  };
}
