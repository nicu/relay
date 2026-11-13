import type { ComponentType } from 'react';
import type { SettingControl } from '../../shared/settings';
import { glassSupported } from '../../shared/window-frame';
import type {
  SettingsRowOf,
  SettingsRowProps,
} from '../view-models/settingsPage';
import {
  SettingsButtonRowContainer,
  SettingsButtonsRowContainer,
  SettingsClearDataRowContainer,
  SettingsDangerRowContainer,
  SettingsLicensesRowContainer,
  SettingsLinkRowContainer,
  SettingsOperatorsRowContainer,
  SettingsShortcutsRowContainer,
  SettingsValueRowContainer,
} from './SettingsActionRowsContainer';
import {
  SettingsAccountRowContainer,
  SettingsMcpClientsRowContainer,
  SettingsMcpStatusRowContainer,
  SettingsMcpToolsRowContainer,
  SettingsPluginsRowContainer,
  SettingsProjectsRowContainer,
  SettingsReposRowContainer,
  SettingsThemesRowContainer,
  SettingsUpdateRowContainer,
} from './SettingsAppRowsContainer';
import { SettingsAssistantRowContainer } from './SettingsAssistantRowContainer';
import {
  SettingsFieldPickerRowContainer,
  SettingsNumberRowContainer,
  SettingsBackgroundRowContainer,
  SettingsFrameRowContainer,
  SettingsSliderRowContainer,
  SettingsSeedRowContainer,
  SettingsSegmentedRowContainer,
  SettingsSelectRowContainer,
  SettingsTextRowContainer,
  SettingsToggleRowContainer,
} from './SettingsPrefRowsContainer';
import {
  SettingsCalendarFeedRowContainer,
  SettingsDaysOffRowContainer,
  SettingsQuietHoursRowContainer,
  SettingsScheduleRowContainer,
  SettingsTimeRangeRowContainer,
  SettingsWeekdaysRowContainer,
} from './SettingsTimeRowsContainer';

/** Each kind of row, by its control. */
const ROWS: {
  [T in SettingControl['type']]: ComponentType<SettingsRowOf<T>>;
} = {
  toggle: SettingsToggleRowContainer,
  select: SettingsSelectRowContainer,
  seed: SettingsSeedRowContainer,
  background: SettingsBackgroundRowContainer,
  frame: SettingsFrameRowContainer,
  slider: SettingsSliderRowContainer,
  segmented: SettingsSegmentedRowContainer,
  text: SettingsTextRowContainer,
  number: SettingsNumberRowContainer,
  'field-picker': SettingsFieldPickerRowContainer,
  'time-range': SettingsTimeRangeRowContainer,
  weekdays: SettingsWeekdaysRowContainer,
  'days-off': SettingsDaysOffRowContainer,
  'calendar-feed': SettingsCalendarFeedRowContainer,
  'quiet-hours': SettingsQuietHoursRowContainer,
  schedule: SettingsScheduleRowContainer,
  themes: SettingsThemesRowContainer,
  account: SettingsAccountRowContainer,
  'mcp-status': SettingsMcpStatusRowContainer,
  update: SettingsUpdateRowContainer,
  'mcp-clients': SettingsMcpClientsRowContainer,
  'mcp-tools': SettingsMcpToolsRowContainer,
  plugins: SettingsPluginsRowContainer,
  repos: SettingsReposRowContainer,
  projects: SettingsProjectsRowContainer,
  shortcuts: SettingsShortcutsRowContainer,
  'search-operators': SettingsOperatorsRowContainer,
  licenses: SettingsLicensesRowContainer,
  button: SettingsButtonRowContainer,
  buttons: SettingsButtonsRowContainer,
  danger: SettingsDangerRowContainer,
  'clear-data': SettingsClearDataRowContainer,
  link: SettingsLinkRowContainer,
  value: SettingsValueRowContainer,
  assistant: SettingsAssistantRowContainer,
};

/**
 * One settings row: draws the kind its control names. Each reads its value
 * and changes it through `settings.set` (or the command the row names).
 */
export function SettingsRowContainer(props: Omit<SettingsRowProps, 'control'>) {
  const control = props.row.control;
  // A custom frame's colours only while it's on.
  const when = props.row.shownWhen;
  if (when === 'glass') {
    if (!glassSupported(window.relay.frame)) return null;
  } else if (when && !props.prefs[when]) return null;
  const Row = ROWS[control.type] as ComponentType<SettingsRowProps>;
  return <Row {...props} control={control} />;
}
