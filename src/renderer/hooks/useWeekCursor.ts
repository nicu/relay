import { isoDate, type CalendarRange } from '../../shared/calendar';
import { createLocalStore, useLocalStore } from './localStore';
import { readAccountItem, writeAccountItem } from './accountStorage';

export interface WeekCursor {
  range: CalendarRange;
  /** The day in view (ISO); its week is shown in the week range. */
  date: string;
}

const RANGE_KEY = 'relay.week.range';

function readRange(): CalendarRange {
  try {
    const stored = readAccountItem(RANGE_KEY);
    return stored === 'day' || stored === 'month' ? stored : 'week';
  } catch {
    return 'week';
  }
}

// One cursor per window, shared by the Timesheet and its summary panel.
const cursor = createLocalStore<WeekCursor>({
  range: readRange(),
  date: isoDate(new Date()),
});

function set(next: Partial<WeekCursor>) {
  cursor.set({ ...cursor.get(), ...next });
  if (next.range) {
    try {
      writeAccountItem(RANGE_KEY, next.range);
    } catch {
      // Storage unavailable: keep it for this session only.
    }
  }
}

/** Which day or week the Timesheet shows, and a way to move it. */
export function useWeekCursor() {
  return [useLocalStore(cursor), set] as const;
}
