import { isoDate } from '../../../shared/calendar';
import {
  DAY_FIELD,
  dayPicks,
  foundDays,
  otherDay,
  type DayChoice,
} from '../../../shared/field-choices';
import { readIssueFields } from '../../data/useIssueDetails';
import type { MenuEntry } from '../useContextMenu';
import {
  note,
  noneRow,
  nothing,
  type FieldMenu,
  type SetField,
} from './fieldMenu';

/**
 * A day: today, tomorrow, next Monday, in two weeks, or one typed
 * (`2026-11-14`, `+3` days, `2w`).
 */
export async function dateMenu(
  key: string,
  field: 'duedate' | 'startDate',
  setField: SetField,
): Promise<FieldMenu | null> {
  const details = await readIssueFields(key);
  if (!details) return null;
  if (field === 'startDate' && !details.hasStartDate) return null;
  const current = field === 'duedate' ? details.dueDate : details.startDate;
  const set = (value: string | null) => void setField({ key, field, value });
  const row = (day: DayChoice): MenuEntry => ({
    label: day.label,
    meta: day.meta,
    checked: day.checked,
    run: day.checked ? nothing : () => set(day.value),
  });
  const today = isoDate(new Date());
  const picks = dayPicks(current, today);
  const other = otherDay(picks, current, today);
  const noun = field === 'duedate' ? 'Due date' : 'Start date';
  return {
    entries: [
      ...(other ? [row(other), { separator: true } as const] : []),
      ...picks.map(row),
      { separator: true },
      noneRow('None', !current, () => set(null)),
    ],
    options: {
      label: `${noun} of ${key}`,
      field: DAY_FIELD,
      find: async (query) => {
        const found = foundDays(query, picks, current, today);
        return found.length > 0
          ? found.map(row)
          : [note('A day: 2026-11-14, +3 for days from today, 2w')];
      },
    },
  };
}
