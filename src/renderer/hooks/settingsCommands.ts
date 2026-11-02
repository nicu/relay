import type { AssistantSettings } from '../../shared/assistant';
import { normalizeDaysOff, type DayOff } from '../../shared/calendar';
import type { PlainCommandId } from '../../shared/commands';
import type { PreferenceKey, Preferences } from '../../shared/settings';
import { runCommand } from './useCommands';

/** Changes a preference, as every Settings row does. */
export const setPref = <K extends PreferenceKey>(
  key: K,
  value: Preferences[K],
) => runCommand('settings.set', { key, value });

/** Changes part of the assistant's setup. */
export const patchAssistant = (
  assistant: AssistantSettings,
  change: Partial<AssistantSettings>,
) => setPref('assistant', { ...assistant, ...change });

/** Saves the days off in the shape they're stored in. */
export const setDaysOff = (daysOff: DayOff[]) =>
  setPref('daysOff', normalizeDaysOff(daysOff));

/** Runs a row's command, which takes no params. */
export const runRowCommand = (command: PlainCommandId) =>
  runCommand(command, undefined);
