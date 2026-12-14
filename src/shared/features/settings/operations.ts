// Settings (docs/settings.md): its page, one preference changed, and
// Settings › Data's clearing and files.

import { z } from 'zod';
import {
  command,
  noInput,
  query,
  typed,
  type PaletteRow,
} from '../../operations';
import { topics } from '../../data/topics';
import {
  SETTINGS,
  type ClearDataTarget,
  type PreferenceKey,
  type SettingsInfo,
  type SettingsSectionId,
} from '../../settings';

const open = z
  .object({
    /** Not checked: an old section's id opens where it went (renamed.ts). */
    section: typed<SettingsSectionId>().optional(),
    row: z.string().optional().catch(undefined),
  })
  .optional();

/** ⌘K: "Settings", then "Settings › <row>" for every row. */
const SETTINGS_ENTRIES: PaletteRow<z.input<typeof open>>[] = [
  { title: 'Settings', params: undefined },
  ...SETTINGS.flatMap((section) =>
    section.groups.flatMap((group) =>
      group.rows.map((row) => ({
        title: `Settings › ${row.paletteLabel ?? row.label}`,
        params: { section: section.id, row: row.id },
      })),
    ),
  ),
];

export const SETTINGS_COMMANDS = {
  /**
   * Shows Settings, on a section and optionally a row: in the tab showing
   * Settings, else in a new tab.
   */
  'settings.open': command({
    keys: 'Mod+,',
    host: 'window',
    title: 'Settings…',
    palette: { section: 'app', title: 'Settings', entries: SETTINGS_ENTRIES },
    input: open,
  }),
  /** Back to app: the page Settings was opened from (a tab opened for it closes). */
  'settings.close': command({
    host: 'window',
    title: 'Back to App',
    input: noInput,
  }),
  /**
   * Picks a mode's background (Dark's or Light's) and shows it: the theme
   * turns to that mode unless it already shows it (themeForBackground).
   */
  'settings.setBackground': command({
    host: 'main',
    title: 'Change background',
    input: z.object({
      mode: z.enum(['dark', 'light']),
      value: z.string(),
    }),
  }),
  /** Changes one preference; main normalises and applies it. */
  'settings.set': command({
    host: 'main',
    title: 'Change setting',
    // Not checked here: main normalises what it's given (an unknown key is
    // dropped), and a window's door refuses the keys it may not set
    // (`refusedFromWindow`).
    input: z.object({
      key: typed<PreferenceKey>(),
      // Its type is the catalog's (`SelfNamingCommands`, commands.ts): a
      // preference's value names the catalog's commands.
      value: typed<unknown>(),
    }),
  }),
  /** Every preference back to its default (the theme too). */
  'settings.reset': command({
    host: 'main',
    title: 'Reset all settings',
    input: noInput,
  }),
  /**
   * Clears what was picked in Settings › Data › Clear data: Jira copies are
   * downloaded again; the user's own data (Inbox, seen marks…) is gone.
   */
  'settings.clearData': command({
    host: 'main',
    title: 'Clear data',
    // A target the app doesn't know is skipped by the handler, and no list
    // clears nothing, as before.
    input: z.object({
      targets: z.array(typed<ClearDataTarget>()).catch([]),
    }),
  }),
  /**
   * Clears the copies of Jira data (`CLEAR_DATA`'s `jira` kind) and syncs
   * them again: Settings › Data & privacy's one way to start Jira's side
   * over. The user's own data stays.
   */
  'settings.downloadJiraAgain': command({
    host: 'main',
    title: 'Download Jira data again',
    input: noInput,
  }),
  /** Signs out and deletes all local data, rules and settings. */
  'settings.removeAllData': command({
    host: 'main',
    title: 'Sign out and remove all data',
    input: noInput,
  }),
  'settings.showDatabase': command({
    host: 'main',
    title: 'Show database file',
    input: noInput,
  }),
  'settings.showLogs': command({
    host: 'main',
    title: 'Show log files',
    input: noInput,
  }),
};

export const SETTINGS_QUERIES = {
  /** Live values for the Settings modal. */
  settingsInfo: query({
    access: 'window',
    input: z.object({}),
    output: typed<SettingsInfo>(),
    reads: [
      'files',
      'issue_lists',
      'issues',
      'rules',
      'settings',
      'sync_state',
    ],
    topic: () => topics.settings(),
  }),
};
