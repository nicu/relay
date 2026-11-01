import { Chip } from '../primitives';
import styles from './SettingsDaysPresenter.module.css';

export interface SettingsDay {
  /** `Date.getDay()`: 0 = Sunday … 6 = Saturday. */
  value: number;
  /** Its short name. */
  label: string;
  on: boolean;
}

/** Weekday chips in week order, each toggled on its own. */
export function SettingsDaysPresenter({
  label,
  days,
  onDay,
}: {
  label: string;
  days: SettingsDay[];
  onDay: (day: number) => void;
}) {
  return (
    <span className={styles.days} role="group" aria-label={label}>
      {days.map((day) => (
        <Chip
          testId={{ id: 'settings-day', 'data-day': day.value }}
          key={day.value}
          selected={day.on}
          onToggle={() => onDay(day.value)}
        >
          {day.label}
        </Chip>
      ))}
    </span>
  );
}
