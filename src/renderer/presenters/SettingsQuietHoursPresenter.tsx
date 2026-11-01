import { Checkbox, Switch } from '../primitives';
import { SettingsTimeRangePresenter } from './SettingsTimeRangePresenter';

export interface QuietHoursValue {
  enabled: boolean;
  start: string;
  end: string;
  weekends: boolean;
}

/** Quiet hours: on/off; while on, the range and "all weekend". */
export function SettingsQuietHoursPresenter({
  value,
  onChange,
}: {
  value: QuietHoursValue;
  onChange: (value: QuietHoursValue) => void;
}) {
  return (
    <>
      {value.enabled && (
        <>
          <SettingsTimeRangePresenter
            label="Quiet hours"
            start={value.start}
            end={value.end}
            onChange={(range) => onChange({ ...value, ...range })}
          />
          <Checkbox
            testId="settings-quiet-hours-weekends"
            checked={value.weekends}
            onChange={(weekends) => onChange({ ...value, weekends })}
          >
            Weekends
          </Checkbox>
        </>
      )}
      <Switch
        testId="settings-quiet-hours-enabled"
        label="Quiet hours"
        checked={value.enabled}
        onChange={(enabled) => onChange({ ...value, enabled })}
      />
    </>
  );
}
