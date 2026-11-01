import { InlineInput, Switch, Text } from '../primitives';
import {
  SettingsDaysPresenter,
  type SettingsDay,
} from './SettingsDaysPresenter';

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
  days: SettingsDay[];
  at: string;
  onToggle: (enabled: boolean) => void;
  onDay: (day: number) => void;
  onTime: (at: string) => void;
}) {
  return (
    <>
      {enabled && (
        <>
          <SettingsDaysPresenter label="Days" days={days} onDay={onDay} />
          <Text testId="settings-schedule-at" variant="detailFaint">
            at
          </Text>
          <InlineInput
            testId={{ id: 'settings-schedule-time', 'data-label': label }}
            variant="time"
            label={`${label} time`}
            value={at}
            onChange={onTime}
          />
        </>
      )}
      <Switch
        testId={{ id: 'settings-schedule-enabled', 'data-label': label }}
        label={label}
        checked={enabled}
        onChange={onToggle}
      />
    </>
  );
}
