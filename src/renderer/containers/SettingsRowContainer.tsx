import type { ComponentType } from 'react';
import type { SettingControl } from '../../shared/settings';
import type {
  SettingsRowOf,
  SettingsRowProps,
} from '../view-models/settingsPage';
import {
  SettingsButtonRowContainer,
  SettingsDangerRowContainer,
  SettingsLicensesRowContainer,
  SettingsShortcutsRowContainer,
} from './SettingsActionRowsContainer';
import {
  SettingsAccessLevelRowContainer,
  SettingsAccessListRowContainer,
  SettingsBrowserSitesRowContainer,
  SettingsPluginListRowContainer,
  SettingsAccountRowContainer,
  SettingsMcpServerRowContainer,
  SettingsReposRowContainer,
  SettingsThemesRowContainer,
  SettingsUpdateRowContainer,
} from './SettingsAppRowsContainer';
import { SettingsAssistantRowContainer } from './SettingsAssistantRowContainer';
import {
  SettingsNumberRowContainer,
  SettingsBackgroundRowContainer,
  SettingsColourRowContainer,
  SettingsSliderRowContainer,
  SettingsSeedRowContainer,
  SettingsSegmentedRowContainer,
  SettingsSelectRowContainer,
  SettingsTextRowContainer,
  SettingsToggleRowContainer,
  SettingsModuleRowContainer,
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
  module: SettingsModuleRowContainer,
  select: SettingsSelectRowContainer,
  seed: SettingsSeedRowContainer,
  background: SettingsBackgroundRowContainer,
  colour: SettingsColourRowContainer,
  slider: SettingsSliderRowContainer,
  segmented: SettingsSegmentedRowContainer,
  text: SettingsTextRowContainer,
  number: SettingsNumberRowContainer,
  'time-range': SettingsTimeRangeRowContainer,
  weekdays: SettingsWeekdaysRowContainer,
  'days-off': SettingsDaysOffRowContainer,
  'calendar-feed': SettingsCalendarFeedRowContainer,
  'quiet-hours': SettingsQuietHoursRowContainer,
  schedule: SettingsScheduleRowContainer,
  themes: SettingsThemesRowContainer,
  account: SettingsAccountRowContainer,
  'mcp-server': SettingsMcpServerRowContainer,
  update: SettingsUpdateRowContainer,
  'access-level': SettingsAccessLevelRowContainer,
  'access-list': SettingsAccessListRowContainer,
  'browser-sites': SettingsBrowserSitesRowContainer,
  'plugin-list': SettingsPluginListRowContainer,
  repos: SettingsReposRowContainer,
  shortcuts: SettingsShortcutsRowContainer,
  licenses: SettingsLicensesRowContainer,
  button: SettingsButtonRowContainer,
  danger: SettingsDangerRowContainer,
  assistant: SettingsAssistantRowContainer,
};

/**
 * One settings row: draws the kind its control names. Each reads its value
 * and changes it through `settings.set` (or the command the row names).
 * Whether it shows at all (`rowShown`) is the page's to decide.
 */
export function SettingsRowContainer(props: Omit<SettingsRowProps, 'control'>) {
  const control = props.row.control;
  const Row = ROWS[control.type] as ComponentType<SettingsRowProps>;
  return <Row {...props} control={control} />;
}
