import { listTally } from '../../../shared/batch';
import { LABELS_FIELD, typedLabels } from '../../../shared/field-choices';
import { plural } from '../../../shared/format';
import { readIssueFields } from '../../data/useIssueDetails';
import { changeMany } from './batch';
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

/**
 * A selection's labels: every label any of them has, checked when all do
 * (else how many); a pick takes it off all of them, or adds it to those
 * without. What's typed is added to every one.
 */
export async function labelsMenuMany(
  keys: readonly string[],
): Promise<FieldMenu | null> {
  const read = await Promise.all(keys.map((key) => readIssueFields(key)));
  const lists = read.flatMap((details) => (details ? [details.labels] : []));
  if (lists.length === 0) return null;
  const tally = listTally(lists);
  const everyone = tally
    .filter(({ count }) => count === lists.length)
    .map(({ value }) => value);
  const edit = (change: { add?: string[]; remove?: string[] }) =>
    void changeMany('issue.editListMany', {
      keys: [...keys],
      field: 'labels',
      ...change,
    });
  return {
    entries:
      tally.length > 0
        ? [
            ...tally.map(({ value, count }) => ({
              label: value,
              checked: count === lists.length,
              meta:
                count < lists.length
                  ? `${count} of ${lists.length}`
                  : undefined,
              run: () =>
                edit(
                  count === lists.length
                    ? { remove: [value] }
                    : { add: [value] },
                ),
            })),
            { separator: true },
            noneRow('None', false, () =>
              edit({ remove: tally.map(({ value }) => value) }),
            ),
          ]
        : [note('No labels: type one to add it')],
    options: {
      label: `Labels of ${plural(keys.length, 'issue')}`,
      field: LABELS_FIELD,
      find: async (query) => {
        const added = typedLabels(query, everyone);
        return added.length > 0
          ? [
              {
                label: `Add ${added.join(', ')}`,
                run: () => edit({ add: added }),
              },
            ]
          : [note('They all have that label')];
      },
    },
  };
}
