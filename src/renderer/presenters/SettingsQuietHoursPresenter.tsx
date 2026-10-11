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
            checked={value.weekends}
            onChange={(weekends) => onChange({ ...value, weekends })}
          >
            Weekends
          </Checkbox>
        </>
      )}
      <Switch
        label="Quiet hours"
        checked={value.enabled}
        onChange={(enabled) => onChange({ ...value, enabled })}
      />
    </>
  );
}
