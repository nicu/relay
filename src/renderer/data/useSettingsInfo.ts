import type { SettingsInfo } from '../../shared/settings';
import { useDataQuery, type ReadResult } from './useDataQuery';

const NO_PARAMS = {};

/** Live values the Settings modal shows: database size, last sync, version, fields. */
export function useSettingsInfo(): ReadResult<SettingsInfo> {
  return useDataQuery('settingsInfo', NO_PARAMS);
}
