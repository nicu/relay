import { InlineInput, Text } from '../primitives';

/** A start–end pair of clock times (`HH:MM`). */
export function SettingsTimeRangePresenter({
  label,
  start,
  end,
  onChange,
}: {
  label: string;
  start: string;
  end: string;
  onChange: (range: { start: string; end: string }) => void;
}) {
  return (
    <>
      <InlineInput
        variant="time"
        label={`${label} start`}
        value={start}
        onChange={(value) => onChange({ start: value, end })}
      />
      <Text variant="detailFaint">–</Text>
      <InlineInput
        variant="time"
        label={`${label} end`}
        value={end}
        onChange={(value) => onChange({ start, end: value })}
      />
    </>
  );
}
