import { Chip, SettingsJoiner, SettingsTimeInput, Switch } from '../primitives';
import styles from './SettingsSchedulePresenter.module.css';

/** A repeating time: on/off; while on, weekday chips and the time. */
export function SettingsSchedulePresenter({
  label,
  enabled,
  days,
  at,
  onToggle,
  onDay,
  onTime,
}: {
  label: string;
  enabled: boolean;
  /** In week order, each with its short name. */
  days: { value: number; label: string; on: boolean }[];
  at: string;
  onToggle: (enabled: boolean) => void;
  onDay: (day: number) => void;
  onTime: (at: string) => void;
}) {
  return (
    <>
      {enabled && (
        <>
          <span className={styles.days} role="group" aria-label="Days">
            {days.map((day) => (
              <Chip
                key={day.value}
                selected={day.on}
                onToggle={() => onDay(day.value)}
              >
                {day.label}
              </Chip>
            ))}
          </span>
          <SettingsJoiner>at</SettingsJoiner>
          <SettingsTimeInput
            label={`${label} time`}
            value={at}
            onChange={onTime}
          />
        </>
      )}
      <Switch label={label} checked={enabled} onChange={onToggle} />
    </>
  );
}
