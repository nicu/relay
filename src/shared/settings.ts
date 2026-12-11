// Settings: the user's preferences and the registry of every settings row
// (docs/settings.md). The modal, its search, ⌘K and later MCP read the
// registry; main owns the values (store `app.preferences`) and changes them
// only through `settings.set`.
//
// Each feature declares its preferences (`features/<feature>/preferences.ts`)
// and its rows (`…/settings-rows.ts`) with src/shared/preferences.ts; this
// file collects them, lays out the sections and groups the rows go in, and
// keeps the machinery that reads them.

import { isLocalEndpoint } from './assistant';
import type { BackgroundMode } from './background';
import type { ThemePreference } from './window-frame';
import { DAY_MS } from './calendar';
import type { PlainCommandId } from './commands';
import { renamedId, renamedKeys } from './renamed';
import type { ModuleId } from './modules';
import type { PlacedSettingRow, Preference } from './preferences';
import { ACCESS_PREFERENCES } from './features/access/preferences';
import { ACCESS_ROWS } from './features/access/settings-rows';
import { AGENTS_PREFERENCES } from './features/agents/preferences';
import { AGENTS_ROWS } from './features/agents/settings-rows';
import { APP_PREFERENCES } from './features/app/preferences';
import { APP_ROWS } from './features/app/settings-rows';
import { APPEARANCE_PREFERENCES } from './features/appearance/preferences';
import { APPEARANCE_ROWS } from './features/appearance/settings-rows';
import { ASSISTANT_PREFERENCES } from './features/assistant/preferences';
import { ASSISTANT_ROWS } from './features/assistant/settings-rows';
import { BROWSER_PREFERENCES } from './features/browser/preferences';
import { CALENDAR_PREFERENCES } from './features/calendar/preferences';
import { CALENDAR_ROWS } from './features/calendar/settings-rows';
import { INBOX_PREFERENCES } from './features/inbox/preferences';
import { INBOX_ROWS } from './features/inbox/settings-rows';
import { ISSUES_PREFERENCES } from './features/issues/preferences';
import { MODULES_PREFERENCES } from './features/modules/preferences';
import { TOOLBARS_PREFERENCES } from './features/toolbars/preferences';
import { MODULES_ROWS } from './features/modules/settings-rows';
import { NAVIGATION_PREFERENCES } from './features/navigation/preferences';
import { NAVIGATION_ROWS } from './features/navigation/settings-rows';
import { PLAYBOOKS_PREFERENCES } from './features/playbooks/preferences';
import { REPOSITORIES_PREFERENCES } from './features/repositories/preferences';
import { REPOSITORIES_ROWS } from './features/repositories/settings-rows';
import { RULES_PREFERENCES } from './features/rules/preferences';
import { SETTINGS_ROWS } from './features/settings/settings-rows';
import { SYNC_PREFERENCES } from './features/sync/preferences';
import { SYNC_ROWS } from './features/sync/settings-rows';
import { WORKLOGS_PREFERENCES } from './features/worklogs/preferences';
import { WORKLOGS_ROWS } from './features/worklogs/settings-rows';

export type { ClockTime, TimeRange } from './preferences';
export type { NotifyFor } from './features/inbox/preferences';
export type { OpenTo } from './features/app/preferences';
export { isProjectKey } from './features/repositories/preferences';

type AnyPreference = Preference<any>;

type Collected<T extends readonly object[]> = T extends readonly [
  infer First,
  ...infer Rest extends readonly object[],
]
  ? First & Collected<Rest>
  : unknown;

/** The features' preferences as one, each key once (a second is a bug). */
function collect<const T extends readonly object[]>(...parts: T): Collected<T> {
  const all: Record<string, AnyPreference> = {};
  for (const part of parts)
    for (const [key, definition] of Object.entries(
      part as Record<string, AnyPreference>,
    )) {
      if (Object.hasOwn(all, key))
        throw new Error(`Preference ${key} is declared twice`);
      all[key] = definition;
    }
  return all as Collected<T>;
}

/** Every preference, by key, in the order they're read and kept. */
const PREFERENCE_DEFINITIONS = collect(
  APP_PREFERENCES,
  MODULES_PREFERENCES,
  TOOLBARS_PREFERENCES,
  NAVIGATION_PREFERENCES,
  CALENDAR_PREFERENCES,
  WORKLOGS_PREFERENCES,
  APPEARANCE_PREFERENCES,
  ISSUES_PREFERENCES,
  INBOX_PREFERENCES,
  SYNC_PREFERENCES,
  RULES_PREFERENCES,
  ACCESS_PREFERENCES,
  BROWSER_PREFERENCES,
  AGENTS_PREFERENCES,
  REPOSITORIES_PREFERENCES,
  PLAYBOOKS_PREFERENCES,
  ASSISTANT_PREFERENCES,
);

type Definitions = typeof PREFERENCE_DEFINITIONS;

/** The user's preferences: each feature's, as its definition types it. */
export type Preferences = {
  [K in keyof Definitions]: Definitions[K]['default'];
};

export type PreferenceKey = keyof Preferences;

const definitions = Object.entries(PREFERENCE_DEFINITIONS) as [
  PreferenceKey,
  AnyPreference,
][];

/** The commit emails as a list: lower case, each once, only addresses. */
export const commitEmailsOf = (prefs: Pick<Preferences, 'commitEmails'>) => [
  ...new Set(
    prefs.commitEmails
      .split(/[,;\s]+/)
      .map((email) => email.trim().toLowerCase())
      .filter((email) => /^[^@]+@[^@]+$/.test(email)),
  ),
];

/**
 * How far back sync reads from Jira, in days: done issues for My work, the
 * involved set and project pages, and Jira's events. What's stored stays
 * after: issues are never deleted (only Download Jira data again clears
 * them); Fetch everything reads further back.
 */
export const SYNC_DAYS = 31;

/** `SYNC_DAYS` in ms. */
export const SYNC_WINDOW = SYNC_DAYS * DAY_MS;

/**
 * When the app's own leftovers go: rule runs and their notifications, the
 * error log, images never viewed, issues looked up in Jira (the issues
 * themselves stay stored).
 */
export const CLEANUP_AFTER = 30 * DAY_MS;

/** Today's behaviour: a fresh install changes nothing. */
export const DEFAULT_PREFERENCES = Object.fromEntries(
  definitions.map(([key, definition]) => [key, definition.default]),
) as Preferences;

/**
 * Where each preference is kept (docs/plans/multi-account.md › Preferences):
 * `app` in userData/app.db, the same whichever account is shown (how the
 * app runs: login, shortcuts, the MCP port, how long a model stays loaded);
 * `account` in the account's database (what is about its site, its work,
 * its notifications, what may reach its data, its repositories and commit
 * emails, its Assistant, and how it looks, so each account can be told
 * apart at a glance). The
 * `app.preferences` store is both, merged.
 */
export const PREFERENCE_SCOPE = Object.fromEntries(
  definitions.map(([key, definition]) => [key, definition.scope]),
) as Record<PreferenceKey, 'app' | 'account'>;

/**
 * Preferences that are gone, kept where they were kept only so loading can
 * read them into what replaced them (`normalizePreferences`), never saved.
 */
const LEGACY_SCOPE: Record<string, 'app' | 'account'> = {
  // The server's level, and an ask toggle each for MCP and the Assistant
  // (Settings › Access took them over).
  mcpMode: 'account',
  mcpAskBeforeWrite: 'account',
  assistantAskBeforeWrite: 'account',
};

/** The preferences kept in one place (`PREFERENCE_SCOPE`), from any set. */
export function preferencesIn(
  scope: 'app' | 'account',
  value: unknown,
): Partial<Preferences> {
  if (!value || typeof value !== 'object') return {};
  return Object.fromEntries(
    Object.entries(value).filter(([key]) =>
      Object.hasOwn(PREFERENCE_SCOPE, key)
        ? PREFERENCE_SCOPE[key as PreferenceKey] === scope
        : LEGACY_SCOPE[key] === scope,
    ),
  ) as Partial<Preferences>;
}

/**
 * The preferences that were app-wide before each account had its own (its
 * look, repositories and commit emails, its Assistant): an account's copy
 * from before accounts doesn't hold them as they are now, app.db does.
 */
export const ONCE_APP_WIDE: readonly PreferenceKey[] = definitions
  .filter(([, definition]) => definition.onceAppWide)
  .map(([key]) => key);

/** `prefs` without what was app-wide until each account had its own. */
export const withoutOnceAppWide = (
  prefs: Partial<Preferences>,
): Partial<Preferences> =>
  Object.fromEntries(
    Object.entries(prefs).filter(
      ([key]) => !ONCE_APP_WIDE.includes(key as PreferenceKey),
    ),
  ) as Partial<Preferences>;

/**
 * The preferences an account sees: the app's, then its own over them. Each
 * part keeps only its own keys, so a stale copy of the other's can't win.
 */
export const mergePreferences = (app: unknown, account: unknown) =>
  normalizePreferences({
    // Kept app-wide before they were each account's (the look, the
    // repositories): an account without its own starts from those.
    ...preferencesIn('account', app),
    ...preferencesIn('app', app),
    ...preferencesIn('account', account),
  });

/**
 * Coerces untrusted input (stored JSON, IPC params) into valid preferences:
 * what earlier versions saved under other names under its name now, then
 * each preference's own read (which may take in what came before it).
 */
export function normalizePreferences(value: unknown): Preferences {
  const stored = renamedKeys(
    'preference',
    value && typeof value === 'object'
      ? (value as Record<string, unknown>)
      : {},
  );
  return Object.fromEntries(
    definitions.map(([key, definition]) => [
      key,
      definition.read(stored[key], { stored, fallback: definition.default }),
    ]),
  ) as Preferences;
}

// ── Registry ──────────────────────────────────────────────────────────────

export type SettingsSectionId =
  | 'general'
  /** Feature modules: a switch each (docs/modules.md). */
  | 'features'
  | 'appearance'
  | 'keyboard'
  | 'notifications'
  | 'schedule'
  | 'timesheet'
  | 'jira'
  | 'repositories'
  | 'model'
  | 'access'
  /** Trusted sites: listed only once there's one (`browserSites`). */
  | 'sites'
  | 'plugins'
  | 'data'
  | 'about'
  /** Opened from About › Licenses; a page of its own, not in the nav. */
  | 'licenses';

export interface SettingOption<V = unknown> {
  /** `keys`: the value is an accelerator, drawn for the platform (`acceleratorLabel`). */
  label: string | 'keys';
  value: V;
}

export type SettingControl =
  | { type: 'toggle'; pref: PreferenceKey }
  | {
      type: 'select';
      pref: PreferenceKey;
      options: SettingOption[];
      /** Each option's value a page: one whose feature is off isn't offered. */
      pageOptions?: true;
    }
  | { type: 'segmented'; pref: PreferenceKey; options: SettingOption[] }
  /** workingHours: a start–end pair. */
  | { type: 'time-range'; pref: 'workingHours' }
  /** workingDays: a chip per weekday. */
  | { type: 'weekdays'; pref: 'workingDays' }
  /** daysOff: the list of days and ranges, with Add and Remove. */
  | { type: 'days-off'; pref: 'daysOff' }
  /** The calendar feed (store `calendar.feed`): its URL, how its last read went, Refresh. */
  | { type: 'calendar-feed' }
  /** quietHours: on/off, start–end, weekends. */
  | { type: 'quiet-hours'; pref: 'quietHours' }
  /** digest: on/off, days, time. */
  | { type: 'schedule'; pref: 'digest' }
  /** The theme cards (store `app.theme`). */
  | { type: 'themes' }
  /** The theme's colour (preference `seed`): presets and any colour. */
  | { type: 'seed'; pref?: 'seed' | 'frameAccent' }
  /** A mode's background (`darkBackground`, `lightBackground`): its presets. */
  | { type: 'background'; mode: BackgroundMode }
  /** A Custom theme colour (the page's, the frame's): presets, any colour, its hex. */
  | { type: 'colour'; pref: 'customBackground' | 'frameBackground' }
  /** A 0 to 100 level by dragging (a contrast). */
  | { type: 'slider'; pref: 'contrast' | 'frameContrast' | 'frameOpacity' }
  /** The Jira account card. */
  | { type: 'account' }
  /** A feature module on or off (preference `modules`, `modules.enable`). */
  | { type: 'module'; module: ModuleId }
  /** The keymap editor: every bindable command, grouped. */
  | { type: 'shortcuts' }
  /** Shows the Licenses page (the open-source packages Relay ships with). */
  | { type: 'licenses' }
  /** The local MCP server: On / Off and its state (store `mcp.status`). */
  | { type: 'mcp-server' }
  /** The version, the latest release and getting it (store `app.update`). */
  | { type: 'update' }
  /** Every AI app's one level, Off / Read / Read & write (`assistantAccess`). */
  | { type: 'access-level' }
  /**
   * The MCP clients of the shown account (store `mcp.status`; Copy config,
   * Regenerate, Remove in each one's menu), then Add client.
   */
  | { type: 'access-list' }
  /** The sites AI apps act on in the browser without asking (`browserSites`), each with Remove. */
  | { type: 'browser-sites' }
  /** The plugins in the plugins folder, each with its access (Settings › Plugins). */
  | { type: 'plugin-list' }
  /** A whole number (e.g. a port). */
  | { type: 'number'; pref: PreferenceKey; min: number; max: number }
  | { type: 'text'; pref: PreferenceKey; placeholder?: string }
  /** Runs a command; `detail` names a live value the modal shows (`dbSize`, `version`). */
  | {
      type: 'button';
      /** `reveal`: it shows a file, "Show in Finder" on macOS (`revealLabel`). */
      label: string | 'reveal';
      command: PlainCommandId;
      detail?: SettingDetail;
    }
  | { type: 'danger'; label: string; command: PlainCommandId; confirm: string }
  /**
   * One part of the Assistant's model (preference `assistant`, the
   * keychain's API key, `assistant.testConnection`).
   */
  | { type: 'assistant'; part: AssistantPart }
  /**
   * Linked repositories (preference `repositories`): one row each with its
   * name and folder, and Add.
   */
  | { type: 'repos' };

/** What an `assistant` row shows or edits. */
export type AssistantPart =
  /** The provider, with its status line and Test beside it. */
  'provider' | 'baseUrl' | 'model' | 'apiKey' | 'privacy';

/** Live values the modal reads from the `settingsInfo` query. */
export type SettingDetail = 'dbSize' | 'version' | 'none';

/**
 * When a row shows (`rowShown`): on the Custom theme or another, where the
 * window can show glass, on Linux, or for the Assistant's provider in use
 * (`endpoint`: an OpenAI-compatible server; `apiKey`: a provider that takes
 * one, not a local endpoint; `model`: any provider but Off).
 */
export type RowShownWhen =
  | 'customTheme'
  | 'presetTheme'
  | 'glass'
  | 'linux'
  | 'endpoint'
  | 'apiKey'
  | 'model'
  /** The local MCP server is on. */
  | 'mcpServer'
  /** Some site may be acted on without asking. */
  | 'browserSites'
  /** A repository is linked (Settings › Repositories). */
  | 'repositories';

export interface SettingRow {
  /** Stable id: `<section>.<name>`. */
  id: string;
  label: string;
  /** The ⌘K entry ("Settings › …") when the label alone reads wrong there. */
  paletteLabel?: string;
  description?: string;
  control: SettingControl;
  /** Shown only then (`rowShown`). */
  shownWhen?: RowShownWhen;
}

export interface SettingsGroup {
  title: string;
  rows: SettingRow[];
  /** A quiet line beside the title. */
  note?: string;
}

export interface SettingsSection {
  id: SettingsSectionId;
  title: string;
  description: string;
  groups: SettingsGroup[];
}

/**
 * Pages of their own that live in Settings (docs/settings.md › Pages in
 * Settings): each keeps its list and right panel, and shows the settings
 * sidebar, its tab titled `Settings › Rules`.
 */
export const SETTINGS_PAGE_IDS = [
  'rules',
  'playbooks',
  'skills',
  'errors',
  'captures',
  'activity',
] as const;
export type SettingsPageId = (typeof SETTINGS_PAGE_IDS)[number];

export const isSettingsPageId = (id: string): id is SettingsPageId =>
  (SETTINGS_PAGE_IDS as readonly string[]).includes(id);

/** A row of the settings sidebar: a section, or a page that lives there. */
export type SettingsNavId = SettingsSectionId | SettingsPageId;

export const SETTINGS_NAV: {
  name: string;
  items: SettingsNavId[];
}[] = [
  {
    name: 'App',
    items: ['general', 'features', 'appearance', 'keyboard', 'notifications'],
  },
  { name: 'Work', items: ['schedule', 'timesheet'] },
  { name: 'Automation', items: ['rules', 'playbooks', 'skills', 'sites'] },
  {
    name: 'Connections',
    items: ['jira', 'repositories', 'model', 'access', 'plugins'],
  },
  { name: 'Diagnostics', items: ['errors', 'captures', 'activity'] },
  { name: 'Data', items: ['data', 'about'] },
];

/** Each section's icon: its row in the settings sidebar, and its tab. */
export const SETTINGS_ICONS: Record<SettingsSectionId, string> = {
  general: 'sliders',
  features: 'lucide:blocks',
  appearance: 'contrast',
  notifications: 'bell',
  keyboard: 'keyboard',
  schedule: 'lucide:clock',
  timesheet: 'calendar',
  jira: 'sync',
  repositories: 'repo',
  model: 'sparkle',
  access: 'plug',
  sites: 'lucide:globe',
  plugins: 'lucide:puzzle',
  data: 'database',
  about: 'info',
  licenses: 'lucide:scale',
};

/** Whether a row shows now (`shownWhen`); `glass` is the window's to say. */
export function rowShown(
  row: Pick<SettingRow, 'shownWhen'>,
  prefs: Pick<
    Preferences,
    'assistant' | 'mcpServer' | 'browserSites' | 'repositories'
  >,
  window: { platform: string; glass: boolean; theme: ThemePreference },
): boolean {
  const { provider, baseUrl } = prefs.assistant;
  switch (row.shownWhen) {
    case undefined:
      return true;
    case 'customTheme':
      return window.theme === 'custom';
    case 'presetTheme':
      return window.theme !== 'custom';
    case 'glass':
      return window.glass;
    case 'mcpServer':
      return prefs.mcpServer;
    case 'browserSites':
      return prefs.browserSites.length > 0;
    case 'repositories':
      return prefs.repositories.length > 0;
    case 'linux':
      return window.platform === 'linux';
    case 'endpoint':
      return provider === 'openai-compatible';
    case 'apiKey':
      return (
        provider === 'anthropic' ||
        provider === 'openai' ||
        (provider === 'openai-compatible' && !isLocalEndpoint(baseUrl))
      );
    case 'model':
      return provider !== 'off';
  }
}

/** A group in the layout: its id (`<section>.<slug>`) is what a row names. */
interface GroupLayout {
  id: string;
  title: string;
  /** A quiet line beside the title. */
  note?: string;
}

/** The sections and their groups, in the modal's order; the rows are the features'. */
const SETTINGS_LAYOUT: (Omit<SettingsSection, 'groups'> & {
  groups: GroupLayout[];
})[] = [
  {
    id: 'general',
    title: 'General',
    description: 'How Relay starts and behaves on your computer.',
    groups: [
      { id: 'general.startup', title: 'Startup' },
      { id: 'general.updates', title: 'Updates' },
    ],
  },
  {
    id: 'features',
    title: 'Features',
    description:
      'Relay starts simple. Turn on more as you need it: nothing is lost when one is off, only hidden.',
    groups: [{ id: 'features.modules', title: '' }],
  },
  {
    id: 'appearance',
    title: 'Appearance',
    description: 'Theme, the window’s frame and what the sidebar shows.',
    groups: [
      { id: 'appearance.theme', title: 'Theme' },
      { id: 'appearance.windowFrame', title: 'Window frame' },
      { id: 'appearance.interface', title: 'Interface' },
    ],
  },
  {
    id: 'keyboard',
    title: 'Keyboard',
    description:
      'Relay’s shortcut over any app, and every shortcut inside it: click one to record a new one.',
    groups: [
      { id: 'keyboard.anywhere', title: 'Anywhere' },
      { id: 'keyboard.inRelay', title: 'In Relay' },
    ],
  },
  {
    id: 'notifications',
    title: 'Notifications',
    description:
      'When the app is allowed to interrupt you. What counts as worth it is decided by your rules.',
    groups: [{ id: 'notifications.desktop', title: 'Desktop' }],
  },
  {
    id: 'schedule',
    title: 'Schedule',
    description:
      'Your working time: the Timesheet’s target, the rules’ working day and when you’re away.',
    groups: [
      { id: 'schedule.week', title: 'Week' },
      { id: 'schedule.workingTime', title: 'Working time' },
      { id: 'schedule.daysOff', title: 'Days off' },
    ],
  },
  {
    id: 'timesheet',
    title: 'Timesheet',
    description: 'How timesheet drafts share out a day from your activity.',
    groups: [{ id: 'timesheet.drafts', title: 'Drafts' }],
  },
  {
    id: 'jira',
    title: 'Jira',
    description: 'Your Atlassian connection and how often Jira is checked.',
    groups: [
      { id: 'jira.account', title: 'Account' },
      { id: 'jira.sync', title: 'Sync' },
    ],
  },
  {
    id: 'repositories',
    title: 'Repositories',
    description:
      'Your local clones, for this account. Relay reads them and never changes them.',
    groups: [{ id: 'repositories.linked', title: 'Linked' }],
  },
  {
    id: 'model',
    title: 'AI model',
    description:
      'The model Relay’s Assistant runs on. It is optional: everything else works without it.',
    groups: [
      { id: 'model.model', title: 'Model' },
      { id: 'model.openIn', title: 'Open in' },
    ],
  },
  {
    id: 'access',
    title: 'Access',
    description:
      'AI apps on this computer that read or change your data through Relay’s MCP server. Relay’s Assistant asks in its chat instead; plugins have theirs in Plugins.',
    groups: [
      { id: 'access.who', title: 'Who can act on your data' },
      { id: 'access.mcpServer', title: 'Local MCP server' },
    ],
  },
  {
    id: 'sites',
    title: 'Trusted sites',
    description:
      'Websites where AI apps act in your browser without asking, as you allowed once from a review.',
    groups: [{ id: 'sites.list', title: '' }],
  },
  {
    id: 'plugins',
    title: 'Plugins',
    description:
      'Plugins add commands and buttons to Relay. Ones you add are off until you turn them on here.',
    groups: [{ id: 'plugins.installed', title: 'Installed' }],
  },
  {
    id: 'data',
    title: 'Data & privacy',
    description: 'Everything is stored on this computer.',
    groups: [
      { id: 'data.storage', title: 'Storage' },
      { id: 'data.reset', title: 'Reset' },
    ],
  },
  {
    id: 'about',
    title: 'About',
    description: 'Relay',
    groups: [{ id: 'about.links', title: '' }],
  },
  {
    id: 'licenses',
    title: 'Licenses',
    description:
      'Relay is built with these open-source packages, under their own licenses.',
    groups: [],
  },
];

/** Every feature's rows; where each goes is its own `section`, `group` and `order`. */
const SETTING_ROWS: readonly PlacedSettingRow[] = [
  ...APP_ROWS,
  ...MODULES_ROWS,
  ...APPEARANCE_ROWS,
  ...NAVIGATION_ROWS,
  ...INBOX_ROWS,
  ...CALENDAR_ROWS,
  ...WORKLOGS_ROWS,
  ...SYNC_ROWS,
  ...REPOSITORIES_ROWS,
  ...ASSISTANT_ROWS,
  ...ACCESS_ROWS,
  ...AGENTS_ROWS,
  ...SETTINGS_ROWS,
];

/** The layout with each group's rows, by `order`; a row whose group isn't laid out is a bug. */
function settingsFrom(
  layout: typeof SETTINGS_LAYOUT,
  rows: readonly PlacedSettingRow[],
): SettingsSection[] {
  const groups = new Map(
    layout.flatMap((section) =>
      section.groups.map((group) => [group.id, section.id] as const),
    ),
  );
  for (const row of rows)
    if (groups.get(row.group) !== row.section)
      throw new Error(
        `Settings row ${row.id}: no group ${row.group} in ${row.section}`,
      );
  return layout.map(({ groups: sectionGroups, ...section }) => ({
    ...section,
    groups: sectionGroups.map(({ id, title, note }) => ({
      title,
      ...(note === undefined ? {} : { note }),
      rows: rows
        .filter((row) => row.group === id)
        .sort((a, b) => a.order - b.order)
        .map(
          ({ section: _section, group: _group, order: _order, ...row }) => row,
        ),
    })),
  }));
}

export const SETTINGS: SettingsSection[] = settingsFrom(
  SETTINGS_LAYOUT,
  SETTING_ROWS,
);

export const settingsSection = (id: SettingsSectionId) =>
  SETTINGS.find((section) => section.id === id) as SettingsSection;

/** A row's id now, for one that moved (renamed.ts). */
export const currentRowId = (rowId: string) => renamedId('settingsRow', rowId);

/** A section's id now, for one that went (renamed.ts); else none. */
export function currentSectionId(
  id: string | undefined,
): SettingsSectionId | undefined {
  if (!id) return undefined;
  if (SETTINGS.some((section) => section.id === id))
    return id as SettingsSectionId;
  const moved = renamedId('settingsSection', id);
  return SETTINGS.some((section) => section.id === moved)
    ? (moved as SettingsSectionId)
    : undefined;
}

/** The section holding a row (`settings.open`'s target), moved ones too. */
export function sectionOfRow(rowId: string | undefined) {
  if (!rowId) return undefined;
  const id = currentRowId(rowId);
  return SETTINGS.find((section) =>
    section.groups.some((group) => group.rows.some((r) => r.id === id)),
  )?.id;
}

/** A group's key on its section's page (`data-group-key`): its place and title. */
export const settingsGroupKey = (index: number, title: string) =>
  `${index}:${title}`;

/** What a search found in one section (`searchSettings`). */
export interface SettingsSearchHit {
  section: SettingsSection;
  /** The section's own title matches. */
  hit: boolean;
  /** Its groups whose title matches or that hold rows that do. */
  groups: {
    key: string;
    title: string;
    /** The group's title matches. */
    hit: boolean;
    /** Its rows whose label, ⌘K label or description match. */
    rows: SettingRow[];
  }[];
}

/**
 * A search across every setting, as the settings sidebar lists it
 * (Linear's): each section whose title matches or that holds a match, its
 * groups whose title matches, and its rows that match; with `shown`, only
 * the rows it shows now (`rowShown`), and no group left without one.
 */
/**
 * Whether a section has something to show: a row shown now, or it fills
 * itself (Licenses: no groups). Trusted sites waits for its first site.
 */
export const sectionShown = (
  section: Pick<SettingsSection, 'groups'>,
  shown: (row: SettingRow) => boolean,
) =>
  section.groups.length === 0 ||
  section.groups.some((group) => group.rows.some(shown));

export function searchSettings(
  query: string,
  shown: (row: SettingRow) => boolean = () => true,
): SettingsSearchHit[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const matches = (text: string | undefined) =>
    (text ?? '').toLowerCase().includes(q);
  return SETTINGS.flatMap((section) => {
    const groups = section.groups.flatMap((group, index) => {
      const visible = group.rows.filter(shown);
      if (visible.length === 0) return [];
      const hit = !!group.title && matches(group.title);
      const rows = visible.filter(
        (row) =>
          matches(row.label) ||
          matches(row.paletteLabel) ||
          matches(row.description),
      );
      return hit || rows.length
        ? [
            {
              key: settingsGroupKey(index, group.title),
              title: group.title,
              hit,
              rows,
            },
          ]
        : [];
    });
    // A section with nothing to show now (Trusted sites, none yet) isn't found.
    if (!sectionShown(section, shown)) return [];
    const hit = matches(section.title);
    return hit || groups.length ? [{ section, hit, groups }] : [];
  });
}

// ── Clear data ────────────────────────────────────────────────────────────

/** What Settings › Data › Clear data can clear, like a browser's "Clear site data". */
export type ClearDataTarget =
  | 'issues'
  | 'details'
  | 'attachments'
  | 'worklogs'
  | 'activity'
  | 'kept'
  | 'drafts'
  | 'searched'
  | 'seen'
  | 'needsMe'
  | 'history'
  | 'rules'
  | 'tabs'
  | 'conversations'
  | 'triage';

export interface ClearDataChoice {
  id: ClearDataTarget;
  label: string;
  description: string;
  /**
   * `jira`: a copy of Jira's data, downloaded again (ticked by default).
   * `yours`: only exists here; cleared is gone (unticked by default).
   */
  kind: 'jira' | 'yours';
}

export const CLEAR_DATA: ClearDataChoice[] = [
  {
    id: 'issues',
    label: 'Issues and lists',
    description: 'My work, involved issues and saved JQL results.',
    kind: 'jira',
  },
  {
    id: 'details',
    label: 'Descriptions and comments',
    description: 'Fetched again when you open an issue.',
    kind: 'jira',
  },
  {
    id: 'attachments',
    label: 'Images and avatars',
    description:
      'Attachment images and videos, and people’s pictures, kept for offline use.',
    kind: 'jira',
  },
  {
    id: 'worklogs',
    label: 'Worklogs',
    description: 'Your logged time, by week.',
    kind: 'jira',
  },
  {
    id: 'activity',
    label: 'Activity history',
    description: 'Changes and comments outside Inbox (Activity keeps them).',
    kind: 'jira',
  },
  {
    id: 'kept',
    label: 'Kept activity',
    description:
      'Older Jira changes, your own activity and your commits, for the Activity page.',
    kind: 'yours',
  },
  {
    id: 'drafts',
    label: 'Timesheet drafts',
    description: 'Drafts not accepted or discarded yet, in every month.',
    kind: 'yours',
  },
  {
    id: 'needsMe',
    label: 'Inbox marks',
    description: 'Read, done and snoozed.',
    kind: 'yours',
  },
  {
    id: 'seen',
    label: '“New” markers',
    description: 'When you last opened each issue.',
    kind: 'yours',
  },
  {
    id: 'searched',
    label: 'Searched issues',
    description: 'Issues you looked up from the command palette.',
    kind: 'yours',
  },
  {
    id: 'tabs',
    label: 'Tabs and pins',
    description: 'Open and pinned tabs, and recently viewed pages.',
    kind: 'yours',
  },
  {
    id: 'conversations',
    label: 'Assistant chats',
    description: 'Every chat with the Assistant, and the drafts in them.',
    kind: 'yours',
  },
  {
    id: 'history',
    label: 'Run history',
    description: 'Past rule runs and the notifications they sent.',
    kind: 'yours',
  },
  {
    id: 'rules',
    label: 'Rules (reset to defaults)',
    description: 'Deletes the rules you made; the built-in ones come back.',
    kind: 'yours',
  },
  {
    id: 'triage',
    label: 'Triage dismissals',
    description: 'Suggestions you dismissed on Triage come back.',
    kind: 'yours',
  },
];

/** Choices as the set their ticks are kept in. */
export const clearDataIds = (choices: readonly ClearDataChoice[]) =>
  new Set<ClearDataTarget>(choices.map((choice) => choice.id));

/** Live values for rows with a `detail`. */
export interface SettingsInfo {
  version: string;
  buildDate: string;
  dbSize: number;
  lastSync: number | null;
  issueCount: number;
  ruleCount: number;
  rulesOn: number;
  /** Custom fields the testing instructions picker offers. */
  fields: { id: string; name: string }[];
  /** The field and template in use now (chosen or found / learned). */
  testField: string | null;
  testTemplate: string | null;
}
