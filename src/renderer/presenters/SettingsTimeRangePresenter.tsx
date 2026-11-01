import { InlineInput, Text } from '../primitives';

/** A start–end pair of clock times (`HH:MM`), or of days (`YYYY-MM-DD`). */
export function SettingsTimeRangePresenter({
  label,
  start,
  end,
  variant = 'time',
  onChange,
}: {
  label: string;
  start: string;
  end: string;
  variant?: 'time' | 'date';
  onChange: (range: { start: string; end: string }) => void;
}) {
  return (
    <>
      <InlineInput
        testId={{ id: 'settings-time-range-start', 'data-label': label }}
        variant={variant}
        label={`${label} start`}
        value={start}
        onChange={(value) => onChange({ start: value, end })}
      />
      <Text variant="detailFaint">–</Text>
      <InlineInput
        testId={{ id: 'settings-time-range-end', 'data-label': label }}
        variant={variant}
        label={`${label} end`}
        value={end}
        onChange={(value) => onChange({ start, end: value })}
      />
    </>
  );
}
