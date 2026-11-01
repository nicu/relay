import type { Ref } from 'react';
import { Button } from '../primitives';

/** A one-of setting: shows the current choice and drops a menu. */
export function SettingsSelectPresenter({
  label,
  value,
  open,
  buttonRef,
  onOpen,
}: {
  label: string;
  /** The current choice's label. */
  value: string;
  open: boolean;
  buttonRef: Ref<HTMLButtonElement>;
  onOpen: () => void;
}) {
  return (
    <Button
      testId={{ id: 'settings-select', 'data-label': label }}
      size="control"
      variant="pick"
      label={`${label}: ${value}`}
      buttonRef={buttonRef}
      expanded={open}
      onClick={onOpen}
    >
      {value}
    </Button>
  );
}
