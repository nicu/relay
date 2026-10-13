import type { PreferenceKey } from '../../shared/settings';
import { runCommand } from '../hooks/useCommands';
import { useDraftField } from '../hooks/useDraftField';
import { InlineInput } from '../primitives';

/**
 * A whole-number preference, saved on blur or Enter and clamped to its
 * range; Esc or a non-number goes back to the saved value.
 */
export function SettingsNumberContainer({
  label,
  pref,
  value,
  min,
  max,
}: {
  label: string;
  pref: PreferenceKey;
  value: number;
  min: number;
  max: number;
}) {
  const field = useDraftField(String(value), (draft) => {
    const parsed = Number.parseInt(draft.trim(), 10);
    if (!Number.isFinite(parsed)) return String(value);
    const next = Math.min(max, Math.max(min, parsed));
    if (next !== value)
      void runCommand('settings.set', { key: pref, value: next });
    return String(next);
  });

  return (
    <InlineInput
      variant="number"
      inputMode="numeric"
      label={label}
      value={field.draft}
      min={min}
      max={max}
      onChange={(next) => field.setDraft(next.replace(/[^\d]/g, ''))}
      onBlur={field.onBlur}
      onKeyDown={field.onKeyDown}
    />
  );
}
