import { listTally } from '../../../shared/batch';
import { LABELS_FIELD, typedLabels } from '../../../shared/field-choices';
import { plural } from '../../../shared/format';
import { readIssueFields } from '../../data/useIssueDetails';
import type { MenuEntry } from '../useContextMenu';
import { changeMany } from './batch';
import { note, noneRow, type FieldMenu } from './fieldMenu';

/** A label's row in a checklist: its box adds or takes it off and keeps the menu open. */
const labelRow = (
  label: string,
  on: boolean,
  change: () => void,
  meta?: string,
): MenuEntry => ({ label, checked: on, meta, toggle: change, run: change });

/**
 * Its labels as a checklist; what's typed adds one, or several. A label
 * taken off stays in the list while the menu is open (`shown`), unchecked,
 * to put back. Each pick adds or removes that one label, so quick toggles
 * never undo each other.
 */
export function labelsMenu(
  key: string,
  shown = new Set<string>(),
): Promise<FieldMenu | null> {
  return labelsMenuMany([key], shown);
}

/**
 * A selection's labels: every label any of them has, checked when all do
 * (else how many); a pick takes it off all of them, or adds it to those
 * without. What's typed is added to every one. One issue's menu is this,
 * for one.
 */
export async function labelsMenuMany(
  keys: readonly string[],
  shown = new Set<string>(),
): Promise<FieldMenu | null> {
  const read = await Promise.all(keys.map((key) => readIssueFields(key)));
  const lists = read.flatMap((details) => (details ? [details.labels] : []));
  if (lists.length === 0) return null;
  const tally = listTally(lists);
  for (const { value } of tally) shown.add(value);
  const countOf = (label: string) =>
    tally.find(({ value }) => value === label)?.count ?? 0;
  const everyone = tally
    .filter(({ count }) => count === lists.length)
    .map(({ value }) => value);
  const edit = (change: { add?: string[]; remove?: string[] }) =>
    void changeMany('issues.editListMany', {
      keys: [...keys],
      field: 'labels',
      ...change,
    });
  const single = keys.length === 1;
  return {
    entries:
      shown.size > 0
        ? [
            ...[...shown].map((label) => {
              const count = countOf(label);
              const all = count === lists.length;
              return labelRow(
                label,
                all,
                () => edit(all ? { remove: [label] } : { add: [label] }),
                count > 0 && !all ? `${count} of ${lists.length}` : undefined,
              );
            }),
            { separator: true },
            noneRow('None', tally.length === 0, () =>
              edit({ remove: tally.map(({ value }) => value) }),
            ),
          ]
        : [note('No labels: type one to add it')],
    options: {
      label: single
        ? `Labels of ${keys[0]}`
        : `Labels of ${plural(keys.length, 'issue')}`,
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
          : [note(single ? 'It has that label' : 'They all have that label')];
      },
      live: async () => (await labelsMenuMany(keys, shown))?.entries ?? [],
    },
  };
}
