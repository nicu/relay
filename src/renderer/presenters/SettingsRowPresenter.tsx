import type { ReactNode } from 'react';
import type { SettingRow } from '../../shared/settings';
import { SettingsRow } from '../primitives';
import { rowSoon } from '../view-models/settingsPage';

/** A setting's line: its label and description, its control at the end. */
export function SettingsRowPresenter({
  row,
  match,
  flash,
  description = row.description,
  children,
}: {
  row: SettingRow;
  match?: [number, number];
  flash: boolean;
  /** Replaces the row's own description (none falls back to it). */
  description?: string;
  children?: ReactNode;
}) {
  return (
    <SettingsRow
      rowId={row.id}
      label={row.label}
      match={match}
      description={description}
      soon={rowSoon(row)}
      flash={flash}
    >
      {children}
    </SettingsRow>
  );
}
