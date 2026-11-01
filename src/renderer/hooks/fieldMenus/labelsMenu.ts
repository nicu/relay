import { LABELS_FIELD, typedLabels } from '../../../shared/field-choices';
import { readIssueFields } from '../../data/useIssueDetails';
import { note, noneRow, type FieldMenu, type SetField } from './fieldMenu';

/**
 * Its labels as a checklist (a pick takes one off); what's typed adds one,
 * or several.
 */
export async function labelsMenu(
  key: string,
  setField: SetField,
): Promise<FieldMenu | null> {
  const details = await readIssueFields(key);
  if (!details) return null;
  const current = details.labels;
  const set = (value: string[]) =>
    void setField({ key, field: 'labels', value });
  return {
    entries:
      current.length > 0
        ? [
            ...current.map((label) => ({
              label,
              checked: true,
              run: () => set(current.filter((other) => other !== label)),
            })),
            { separator: true },
            noneRow('None', false, () => set([])),
          ]
        : [note('No labels: type one to add it')],
    options: {
      label: `Labels of ${key}`,
      field: LABELS_FIELD,
      find: async (query) => {
        const added = typedLabels(query, current);
        return added.length > 0
          ? [
              {
                label: `Add ${added.join(', ')}`,
                run: () => set([...current, ...added]),
              },
            ]
          : [note('It has that label')];
      },
    },
  };
}
