import {
  POINTS,
  POINTS_FIELD,
  typedPoints,
} from '../../../shared/field-choices';
import { readIssueFields } from '../../data/useIssueDetails';
import {
  note,
  noneRow,
  nothing,
  type FieldMenu,
  type SetField,
} from './fieldMenu';

/** Story points: the usual sizes, or any number typed. */
export async function pointsMenu(
  key: string,
  setField: SetField,
): Promise<FieldMenu | null> {
  const details = await readIssueFields(key);
  if (!details?.points) return null;
  const current = details.points.value;
  const set = (value: number | null) =>
    void setField({ key, field: 'points', value });
  return {
    entries: [
      ...POINTS.map((value) => ({
        label: String(value),
        checked: value === current,
        run: value === current ? nothing : () => set(value),
      })),
      { separator: true },
      noneRow('None', current === null, () => set(null)),
    ],
    options: {
      label: `Points of ${key}`,
      field: POINTS_FIELD,
      find: async (query) => {
        const value = typedPoints(query);
        return value !== null
          ? [{ label: `Set to ${value}`, run: () => set(value) }]
          : [note('Points are a number, 0 or more')];
      },
    },
  };
}
