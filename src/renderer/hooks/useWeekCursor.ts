import { useSyncExternalStore } from 'react';
import { isoDate, type CalendarRange } from '../../shared/calendar';

export interface WeekCursor {
  range: CalendarRange;
  /** The day in view (ISO); its week is shown in the week range. */
  date: string;
}

const RANGE_KEY = 'jiraAssistant.week.range';

function readRange(): CalendarRange {
  try {
    const stored = localStorage.getItem(RANGE_KEY);
    return stored === 'day' || stored === 'month' ? stored : 'week';
  } catch {
    return 'week';
  }
}

// One cursor per window, shared by the Week page and its summary panel.
let cursor: WeekCursor = { range: readRange(), date: isoDate(new Date()) };
const listeners = new Set<() => void>();

function set(next: Partial<WeekCursor>) {
  cursor = { ...cursor, ...next };
  if (next.range) {
    try {
      localStorage.setItem(RANGE_KEY, next.range);
    } catch {
      // Storage unavailable: keep it for this session only.
    }
  }
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Which day or week the Week page shows, and a way to move it. */
export function useWeekCursor() {
  const value = useSyncExternalStore(subscribe, () => cursor);
  return [value, set] as const;
}
