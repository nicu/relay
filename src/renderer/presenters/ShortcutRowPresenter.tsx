import type { KeyboardEvent } from 'react';
import { Button, SettingsRow, ShortcutKeys } from '../primitives';

export interface ShortcutRowView {
  id: string;
  label: string;
  /** The searched run of `label`, `[start, end)`. */
  match?: [number, number];
  /** The keys shown: the binding, or the one being recorded. */
  keys: string[];
  state: 'idle' | 'recording' | 'invalid';
  placeholder: string;
  /** Keys pressed go to the recorder, not to Settings or the window. */
  recording: boolean;
  keysLabel: string;
  /** A hint while recording, a rule the keys break, or the clash. */
  message?: string;
  /** Differs from the default: offers Reset. */
  changed: boolean;
  /** A clash waits for the user: Replace or Cancel. */
  clash: boolean;
}

/** One command: its title (and any message) left; Reset and its keys right. */
export function ShortcutRowPresenter({
  row,
  onRecord,
  onKeyDown,
  onBlur,
  onReset,
  onReplace,
  onCancel,
}: {
  row: ShortcutRowView;
  onRecord: () => void;
  onKeyDown: (event: KeyboardEvent<HTMLButtonElement>) => void;
  onBlur: () => void;
  onReset: () => void;
  onReplace: () => void;
  onCancel: () => void;
}) {
  return (
    <SettingsRow
      testId={{ id: 'shortcut-row', 'data-command-id': row.id }}
      rowId={`keyboard.${row.id}`}
      label={row.label}
      match={row.match}
      description={row.message}
    >
      {row.clash ? (
        <>
          <Button
            testId="shortcut-row-cancel"
            size="control"
            variant="raised"
            onClick={onCancel}
          >
            Cancel
          </Button>
          <Button
            testId="shortcut-row-replace"
            size="control"
            variant="raised"
            onClick={onReplace}
          >
            Replace
          </Button>
        </>
      ) : (
        row.changed && (
          <Button
            testId="shortcut-row-reset"
            size="control"
            variant="raised"
            label={`Reset ${row.label}`}
            onClick={onReset}
          >
            Reset
          </Button>
        )
      )}
      <ShortcutKeys
        testId="shortcut-row-keys"
        keys={row.keys}
        state={row.state}
        recording={row.recording}
        placeholder={row.placeholder}
        label={row.keysLabel}
        onClick={onRecord}
        onKeyDown={onKeyDown}
        onBlur={onBlur}
      />
    </SettingsRow>
  );
}
