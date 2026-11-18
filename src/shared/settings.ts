// Settings: the user's preferences and the registry of every settings row
// (docs/settings.md). The modal, its search, ⌘K and later MCP read the
// registry; main owns the values (store `app.preferences`) and changes them
// only through `settings.set`.

import {
  AGENT_TARGETS,
  isAgentTarget,
  type AgentTarget,
  type ClaudeCodeIn,
} from './agents';
import {
  ANY_PROJECT,
  ASSISTANT_PROVIDERS,
  assistantSetUp,
  DEFAULT_ASSISTANT,
  folderName,
  repositoriesFromRepoMap,
  type AssistantSettings,
  type RepoMap,
  type Repository,
} from './assistant';
import {
  DAY_MS,
  DAY_NAMES,
  normalizeDaysOff,
  WORK_WEEK,
  type DayOff,
} from './calendar';
import {
  backgroundsFromSurfaces,
  DEFAULT_BACKGROUND,
  normalizeHex,
  type BackgroundMode,
  DEFAULT_CONTRAST,
} from './background';
import type { CommandId, PlainCommandId } from './commands';
import type { PluginAccess } from './plugins/manifest';
import type { QuickActionPref } from './skills';
import { SIGNAL_WEIGHTS } from './timesheet';

/** "HH:MM", local time. */
export type ClockTime = string;

export interface TimeRange {
  start: ClockTime;
  end: ClockTime;
}

/** What shows a desktop notification (`notifyFor`). */
export type NotifyFor = 'inbox' | 'rules' | 'off';

export interface Preferences {
  // General
  openAtLogin: boolean;
  /**
   * The global shortcut that shows the spotlight (⌘P's issue palette from
   * any app), as an Electron accelerator; `off`: none.
   */
  spotlightShortcut:
    | 'off'
    | 'Alt+Space'
    | 'Control+Space'
    | 'Shift+CommandOrControl+Space';
  /** `last`: where the window was when the app last closed. */
  openTo: 'last' | 'needs-me' | 'my-work' | 'week' | 'rules';
  showInMenuBar: boolean;
  dockBadge: 'needs_me' | 'unread' | 'off';
  /** 0 = Sunday … 6 = Saturday. */
  weekStartsOn: number;
  timeFormat: '24h' | '12h';
  workingHours: TimeRange;
  /** The unpaid break inside Working hours, in minutes: a day's hours are the range less it. */
  breakMinutes: 0 | 30 | 45 | 60 | 90;
  /**
   * Worklogs logged or changed in the app last a whole number of these
   * minutes (rounded up, one at least, never past the working day); so do
   * timesheet drafts. 1: any minute.
   */
  worklogStepMinutes: 1 | 5 | 10 | 15 | 30;
  /**
   * Auto-fit Drafts: a timesheet draft moved or resized, the day's drafts
   * the user hasn't set share what's left of its hours again
   * (shared/timesheet.ts › fitDay).
   */
  autoFitDrafts: boolean;
  /**
   * A Built-in model stays loaded in the Assistant's process this many
   * minutes after an answer, so the next one starts at once; 0 unloads it
   * after each answer.
   */
  builtinKeepLoadedMinutes: 0 | 2 | 5 | 10 | 30 | 60;
  /**
   * Timesheet drafts (Settings › Timesheet): how much each kind of signal
   * weighs when a day's time is shared out (shared/timesheet.ts).
   */
  weightCommit: number;
  weightComment: number;
  weightStatus: number;
  weightCreated: number;
  weightAssigned: number;
  weightHandoff: number;
  weightField: number;
  /** Fields whose changes are no signal, comma-separated (`Rank, Sprint`). */
  draftIgnoredFields: string;
  /** Projects and issues that never get drafts, comma-separated (`SUPPORT, PAY-12`). */
  draftExcluded: string;
  /** Weekdays worked (0 = Sunday … 6 = Saturday); shared/calendar.ts reads them. */
  workingDays: number[];
  /** Holidays and leave: single days or inclusive ranges of ISO dates. */
  daysOff: DayOff[];
  autoUpdate: boolean;
  // Appearance
  /**
   * The theme's colour (`#rrggbb`): the accent, and every colour derived
   * from it (tokens.css › Light and Dark).
   */
  seed: string;
  /**
   * Dark's background (`#rrggbb`): every surface of Dark steps lighter from
   * it, on its hue and chroma (tokens.css, shared/background.ts).
   */
  darkBackground: string;
  /** Light's background (`#rrggbb`): the page; Light's surfaces step darker. */
  lightBackground: string;
  /**
   * How far surfaces step from the background, and quieter text from it
   * (0 to 100; 50: Graphite's and Paper's own steps). tokens.css `--k`.
   */
  contrast: number;
  /**
   * The window's frame (the title row, the sidebar, the status bar, around
   * the page's card) in colours of its own: `frameBackground`, its accent
   * `frameAccent` and `frameContrast`, its text and icons following its
   * background. Off: the frame is the sidebar's tone of the background.
   */
  customFrame: boolean;
  /** The right panel against the page: a step darker, the same, or lighter. */
  panelTone: 'darker' | 'same' | 'lighter';
  frameBackground: string;
  frameAccent: string;
  frameContrast: number;
  /**
   * How opaque the window's frame is (0 to 100; 100: solid). Below it, the
   * system's frosted glass shows through the frame's tint (macOS vibrancy,
   * Windows 11 acrylic; `glassSupported`), the page's card staying solid.
   */
  frameOpacity: number;
  /** Clay's shape: soft raised surfaces, sunken fields, rounder corners. */
  clay: boolean;
  fontSize: 12 | 14;
  sidebarEpics: boolean;
  /**
   * How many recently shown tabs stay mounted, hidden, so going back to one
   * is instant (1 to 10; 1: only the shown one). The rest restore from a
   * snapshot (docs/ui-structure.md › Tabs).
   */
  tabsKeptAlive: number;
  /**
   * Linux's window frame: `auto` (the app's own row with drawn buttons, the
   * system's frame under a tiling window manager), `app` or `system`.
   * Read when a window is made.
   */
  windowFrame: 'auto' | 'app' | 'system';
  /** Comments and Activity run oldest first (newest first by default, as Jira). */
  threadOldestFirst: boolean;
  /** An issue's Worklogs tab lists only the user's own (its total still counts everyone's). */
  worklogsMineOnly: boolean;
  // Notifications
  /**
   * What shows a desktop notification: what reaches Inbox (and rules that
   * say Notify), only rules that say Notify, or nothing.
   */
  notifyFor: NotifyFor;
  sound: 'off' | 'subtle' | 'default';
  quietHours: TimeRange & { enabled: boolean; weekends: boolean };
  digest: { enabled: boolean; days: number[]; at: ClockTime };
  // Keyboard: command id → binding (`Mod+K`), or null to unbind.
  shortcuts: Partial<Record<CommandId, string | null>>;
  // Account & sync
  syncEveryMinutes: 1 | 5 | 15 | 30 | 60;
  syncOnWake: boolean;
  /**
   * How long anything is kept around, in days: done issues in My work and
   * the involved set, activity, rule history, notifications, issues looked
   * up in Jira and unviewed images. Never Inbox: its items stay until cleared.
   */
  keepDays: 7 | 14 | 30 | 90;
  // Workflow & rules
  rulesRunAfterSync: boolean;
  /** Custom field id; null = found by name. */
  testField: string | null;
  /** Template text; null = learned from issues. */
  testTemplate: string | null;
  // Data & privacy
  /** Keep viewed images on disk; off: fetched from Jira each time. */
  cacheAttachments: boolean;
  /** The cache's size limit; the least recently viewed go first. */
  attachmentsMaxMB: 250 | 500 | 1000 | 2000;
  crashReports: boolean;
  // MCP server (docs/mcp-server.md)
  mcpMode: 'off' | 'read' | 'read-write';
  mcpPort: number;
  mcpAskBeforeWrite: boolean;
  /** `jql_search`: clients may query Jira itself, beyond what the app has stored. */
  mcpAllowJql: boolean;
  /**
   * Tools MCP clients don't get (Settings › MCP & integrations › Tools), by
   * name: listed off, so a tool added later starts on. The Assistant ignores it.
   */
  mcpDisabledTools: string[];
  // Plugins (docs/plugins.md)
  /**
   * What each plugin may do, by id; one not named is off. Set through
   * `plugins.setAccess`, which keeps it within what the plugin asks for.
   */
  pluginAccess: Record<string, PluginAccess>;
  // Open in… (docs/open-in-apps.md)
  /** The outside app Open in… uses by default (its shortcut, the header button). */
  agentDefault: AgentTarget;
  /** Claude Code opens in Claude Desktop's Code tab or in a terminal. */
  claudeCodeIn: ClaudeCodeIn;
  /** Where the Assistant composer's Send goes, as last picked. */
  composerSendTo: AgentTarget | 'assistant';
  // Assistant (docs/assistant.md); an API key is in the keychain, not here.
  assistant: AssistantSettings;
  /** Linked repositories (docs/assistant.md › Repositories). */
  repositories: Repository[];
  /**
   * A new branch's name, as Copy Branch Name makes it (docs/plans/
   * git-status.md): `{key}` and `{title}` (lower case, dashes, 40 at most).
   */
  branchName: '{key}-{title}' | '{type}/{key}-{title}' | '{key}';
  /**
   * The playbook a new branch of an issue offers to run (docs/plans/
   * playbooks.md › Triggers); '' never.
   */
  branchPlaybook: string;
  /** The playbook a merged branch of an issue offers to run; '' never. */
  mergePlaybook: string;
  /**
   * The emails the user commits with, comma-separated: Activity counts a
   * repository's commits by them as well as by its git `user.email`
   * (`commitEmailsOf`; docs/plans/activity.md). Git's config is never changed.
   */
  commitEmails: string;
  /**
   * The last repositories picked in a chat, by Jira project key (`*` for a
   * chat about no one project): pre-selected the next time a chat asks.
   * Ids, or `['all']`.
   */
  projectRepos: Record<string, string[]>;
  // Settings › Assistant (docs/assistant.md › Quick actions)
  /**
   * The quick actions checklist in its order, ticked or not; null while the
   * shipped defaults stand (`DEFAULT_QUICK_ACTIONS`). Read with
   * `quickActionRows`.
   */
  quickActions: QuickActionPref[] | null;
  /** Answers and drafts may read the linked repositories. */
  useCode: boolean;
  /**
   * What the Assistant may change: `read` (the default) only reads;
   * `read-write` also gets the MCP server's write tools (timesheet drafts,
   * Jira changes, Inbox triage), whatever the MCP server's own mode.
   */
  assistantAccess: 'read' | 'read-write';
  /** With `read-write`: its writes wait in Inbox for your OK, as MCP's do. */
  assistantAskBeforeWrite: boolean;
}

export type PreferenceKey = keyof Preferences;

/** The commit emails as a list: lower case, each once, only addresses. */
export const commitEmailsOf = (prefs: Pick<Preferences, 'commitEmails'>) => [
  ...new Set(
    prefs.commitEmails
      .split(/[,;\s]+/)
      .map((email) => email.trim().toLowerCase())
      .filter((email) => /^[^@]+@[^@]+$/.test(email)),
  ),
];

/** The keep window in ms: what's older is let go (never Inbox's items). */
export const keepWindow = (prefs: Pick<Preferences, 'keepDays'>) =>
  prefs.keepDays * DAY_MS;

/** Today's behaviour: a fresh install changes nothing. */
export const DEFAULT_PREFERENCES: Preferences = {
  openAtLogin: false,
  spotlightShortcut: 'Alt+Space',
  openTo: 'last',
  showInMenuBar: false,
  dockBadge: 'unread',
  weekStartsOn: 1,
  timeFormat: '24h',
  workingHours: { start: '09:00', end: '18:00' },
  breakMinutes: 60,
  worklogStepMinutes: 15,
  autoFitDrafts: false,
  builtinKeepLoadedMinutes: 10,
  weightCommit: SIGNAL_WEIGHTS.commit,
  weightComment: SIGNAL_WEIGHTS.comment,
  weightStatus: SIGNAL_WEIGHTS.status,
  weightCreated: SIGNAL_WEIGHTS.created,
  weightAssigned: SIGNAL_WEIGHTS.assigned,
  weightHandoff: SIGNAL_WEIGHTS.handoff,
  weightField: SIGNAL_WEIGHTS.field,
  draftIgnoredFields: 'Rank, Sprint',
  draftExcluded: '',
  workingDays: WORK_WEEK,
  daysOff: [],
  autoUpdate: true,
  seed: '#5e6ad2',
  darkBackground: DEFAULT_BACKGROUND.dark,
  lightBackground: DEFAULT_BACKGROUND.light,
  contrast: DEFAULT_CONTRAST,
  customFrame: false,
  panelTone: 'same',
  frameBackground: '#26272b',
  frameAccent: '#5e6ad2',
  frameContrast: DEFAULT_CONTRAST,
  frameOpacity: 100,
  clay: false,
  fontSize: 12,
  sidebarEpics: true,
  tabsKeptAlive: 1,
  windowFrame: 'auto',
  threadOldestFirst: false,
  worklogsMineOnly: true,
  notifyFor: 'inbox',
  sound: 'subtle',
  quietHours: { enabled: false, start: '19:00', end: '08:30', weekends: true },
  digest: { enabled: false, days: [1, 2, 3, 4, 5], at: '09:00' },
  shortcuts: {},
  syncEveryMinutes: 5,
  syncOnWake: true,
  keepDays: 30,
  rulesRunAfterSync: true,
  testField: null,
  testTemplate: null,
  cacheAttachments: true,
  attachmentsMaxMB: 500,
  crashReports: false,
  mcpMode: 'off',
  mcpPort: 47824,
  mcpAskBeforeWrite: true,
  mcpAllowJql: false,
  mcpDisabledTools: [],
  pluginAccess: {},
  agentDefault: 'claude-code',
  claudeCodeIn: 'desktop',
  composerSendTo: 'assistant',
  assistant: DEFAULT_ASSISTANT,
  repositories: [],
  branchName: '{key}-{title}',
  branchPlaybook: 'start-work',
  mergePlaybook: 'ready-for-review',
  commitEmails: '',
  projectRepos: {},
  quickActions: null,
  useCode: true,
  assistantAccess: 'read',
  assistantAskBeforeWrite: true,
};

const isTime = (value: unknown): value is ClockTime =>
  typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);

const oneOf = <T>(value: unknown, options: readonly T[], fallback: T): T =>
  options.includes(value as T) ? (value as T) : fallback;

/** What a signal can weigh (Settings › Timesheet's choices). */
const WEIGHTS = [0, 0.25, 0.5, 1, 2, 3] as const;

const WEIGHT_OPTIONS: SettingOption[] = WEIGHTS.map((w) => ({
  label: w === 0 ? 'None' : `×${w}`,
  value: w,
}));

const bool = (value: unknown, fallback: boolean) =>
  typeof value === 'boolean' ? value : fallback;

/** Each plugin's access by id, dropping what isn't one. */
function pluginAccessOf(value: unknown): Record<string, PluginAccess> {
  if (typeof value !== 'object' || value === null || Array.isArray(value))
    return {};
  return Object.fromEntries(
    Object.entries(value).filter(
      (entry): entry is [string, PluginAccess] =>
        entry[1] === 'off' || entry[1] === 'read' || entry[1] === 'read-write',
    ),
  );
}

function range(value: unknown, fallback: TimeRange): TimeRange {
  const v = (value ?? {}) as Partial<TimeRange>;
  return {
    start: isTime(v.start) ? v.start : fallback.start,
    end: isTime(v.end) ? v.end : fallback.end,
  };
}

/** A Jira project key: `PAY`, `ONE2`. */
export const isProjectKey = (value: unknown): value is string =>
  typeof value === 'string' && /^[A-Z][A-Z0-9_]*$/.test(value);

function assistant(value: unknown): AssistantSettings {
  const v = (value ?? {}) as Partial<Record<keyof AssistantSettings, unknown>>;
  const d = DEFAULT_ASSISTANT;
  return {
    provider: oneOf(v.provider, ASSISTANT_PROVIDERS, d.provider),
    baseUrl:
      typeof v.baseUrl === 'string' && v.baseUrl.trim()
        ? v.baseUrl.trim()
        : d.baseUrl,
    model: typeof v.model === 'string' ? v.model.trim() : d.model,
  };
}

/** The stored `repos` map (a project key → its folder), read only to migrate it. */
function repos(value: unknown): RepoMap {
  if (!value || typeof value !== 'object') return {};
  return Object.fromEntries(
    Object.entries(value).filter(
      ([project, folder]) =>
        isProjectKey(project) && typeof folder === 'string' && folder !== '',
    ),
  );
}

const strings = (value: unknown) =>
  Array.isArray(value)
    ? [
        ...new Set(
          value
            .filter((item): item is string => typeof item === 'string')
            .map((item) => item.trim())
            .filter(Boolean),
        ),
      ]
    : [];

/**
 * The linked repositories; while none were ever saved (no array stored),
 * the v1 `repos` map read as repositories.
 */
function repositories(value: unknown, legacy: RepoMap): Repository[] {
  if (!Array.isArray(value)) return repositoriesFromRepoMap(legacy);
  const seen = new Set<string>();
  // Names prefix paths in the code tools: no separators, unique in any case.
  const names = new Set<string>();
  const result: Repository[] = [];
  for (const item of value) {
    if (!item || typeof item !== 'object') continue;
    const v = item as Record<string, unknown>;
    if (typeof v.id !== 'string' || !v.id || seen.has(v.id)) continue;
    // Relative paths would resolve against the app's working directory.
    if (typeof v.path !== 'string' || !isAbsolutePath(v.path)) continue;
    seen.add(v.id);
    const wanted =
      (typeof v.name === 'string' ? v.name : '')
        .trim()
        .replace(/[\\/]+/g, '-')
        .replace(/^\.+/, '') || folderName(v.path);
    let name = wanted;
    for (let n = 2; names.has(name.toLowerCase()); n++) name = `${wanted}-${n}`;
    names.add(name.toLowerCase());
    // Roles, projects, components and labels of earlier versions go.
    result.push({ id: v.id, name, path: v.path });
  }
  return result;
}

/**
 * The last repositories picked, by project (`*` for chats about no one
 * project): pre-selected when a chat asks which to read. Ids, or `all`.
 */
function projectRepos(value: unknown): Record<string, string[]> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const result: Record<string, string[]> = {};
  for (const [key, ids] of Object.entries(value as Record<string, unknown>)) {
    const project = key.trim().toUpperCase();
    const kept = strings(ids);
    if ((project === ANY_PROJECT || isProjectKey(project)) && kept.length > 0)
      result[project] = kept;
  }
  return result;
}

/**
 * A command's id as it is now, for shortcuts saved before it moved: Go ›
 * Rules was `nav.flow`, and skills were recipes (`recipes.new`,
 * `assistant.runRecipe`, ...).
 */
export function movedCommandId(id: string): string {
  if (id === 'nav.flow') return 'nav.rules';
  return id.replace(/Recipe/g, 'Skill').replace(/recipe/g, 'skill');
}

/** The quick actions checklist; null (the shipped defaults) when not a list. */
function quickActions(value: unknown): QuickActionPref[] | null {
  if (!Array.isArray(value)) return null;
  const seen = new Set<string>();
  const rows: QuickActionPref[] = [];
  for (const item of value) {
    if (!item || typeof item !== 'object') continue;
    const v = item as Record<string, unknown>;
    // Skills were recipes: a list saved before names `recipeId`.
    const skillId = v.skillId ?? v.recipeId;
    if (typeof skillId !== 'string' || !skillId) continue;
    if (seen.has(skillId)) continue;
    seen.add(skillId);
    rows.push({ skillId, enabled: v.enabled === true });
  }
  return rows;
}

/** `/…` or a drive (`C:\…`, `\\server\…`): shared code has no `path` module. */
const isAbsolutePath = (value: string) =>
  /^(\/|[A-Za-z]:[\\/]|\\\\)/.test(value);

const days = (value: unknown, fallback: number[]) =>
  Array.isArray(value)
    ? [
        ...new Set(
          value.filter(
            (d): d is number => Number.isInteger(d) && d >= 0 && d <= 6,
          ),
        ),
      ].sort()
    : fallback;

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
export const PREFERENCE_SCOPE: Record<PreferenceKey, 'app' | 'account'> = {
  openAtLogin: 'app',
  spotlightShortcut: 'app',
  openTo: 'account',
  showInMenuBar: 'app',
  dockBadge: 'account',
  weekStartsOn: 'app',
  timeFormat: 'app',
  workingHours: 'account',
  breakMinutes: 'account',
  worklogStepMinutes: 'account',
  autoFitDrafts: 'account',
  builtinKeepLoadedMinutes: 'app',
  weightCommit: 'account',
  weightComment: 'account',
  weightStatus: 'account',
  weightCreated: 'account',
  weightAssigned: 'account',
  weightHandoff: 'account',
  weightField: 'account',
  draftIgnoredFields: 'account',
  draftExcluded: 'account',
  workingDays: 'account',
  daysOff: 'account',
  autoUpdate: 'app',
  seed: 'account',
  darkBackground: 'account',
  lightBackground: 'account',
  contrast: 'account',
  customFrame: 'account',
  panelTone: 'account',
  frameBackground: 'account',
  frameAccent: 'account',
  frameContrast: 'account',
  frameOpacity: 'account',
  clay: 'account',
  fontSize: 'account',
  sidebarEpics: 'account',
  tabsKeptAlive: 'app',
  windowFrame: 'app',
  threadOldestFirst: 'account',
  worklogsMineOnly: 'account',
  notifyFor: 'account',
  sound: 'account',
  quietHours: 'account',
  digest: 'account',
  shortcuts: 'app',
  syncEveryMinutes: 'account',
  syncOnWake: 'account',
  keepDays: 'account',
  rulesRunAfterSync: 'account',
  testField: 'account',
  testTemplate: 'account',
  cacheAttachments: 'account',
  attachmentsMaxMB: 'account',
  crashReports: 'app',
  mcpMode: 'account',
  mcpPort: 'app',
  mcpAskBeforeWrite: 'account',
  mcpAllowJql: 'account',
  mcpDisabledTools: 'account',
  pluginAccess: 'account',
  agentDefault: 'account',
  claudeCodeIn: 'account',
  composerSendTo: 'account',
  assistant: 'account',
  repositories: 'account',
  branchName: 'account',
  branchPlaybook: 'account',
  mergePlaybook: 'account',
  commitEmails: 'account',
  projectRepos: 'account',
  quickActions: 'account',
  useCode: 'account',
  assistantAccess: 'account',
  assistantAskBeforeWrite: 'account',
};

/** The preferences kept in one place (`PREFERENCE_SCOPE`), from any set. */
export function preferencesIn(
  scope: 'app' | 'account',
  value: unknown,
): Partial<Preferences> {
  if (!value || typeof value !== 'object') return {};
  return Object.fromEntries(
    Object.entries(value).filter(
      ([key]) =>
        Object.hasOwn(PREFERENCE_SCOPE, key) &&
        PREFERENCE_SCOPE[key as PreferenceKey] === scope,
    ),
  ) as Partial<Preferences>;
}

/**
 * The preferences that were app-wide before each account had its own (its
 * look, repositories and commit emails, its Assistant): an account's copy
 * from before accounts doesn't hold them as they are now, app.db does.
 */
export const ONCE_APP_WIDE: readonly PreferenceKey[] = [
  'seed',
  'darkBackground',
  'lightBackground',
  'contrast',
  'customFrame',
  'panelTone',
  'frameBackground',
  'frameAccent',
  'frameContrast',
  'frameOpacity',
  'clay',
  'fontSize',
  'repositories',
  'commitEmails',
  'assistant',
];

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

/** Coerces untrusted input (stored JSON, IPC params) into valid preferences. */
/** A 0 to 100 level (a contrast), whole, else the default. */
const level = (value: unknown, fallback: number) =>
  typeof value === 'number' && Number.isFinite(value)
    ? Math.min(100, Math.max(0, Math.round(value)))
    : fallback;

export function normalizePreferences(value: unknown): Preferences {
  const v = (value ?? {}) as Partial<Record<PreferenceKey, unknown>>;
  // `surfaces` (neutral, warm or tinted; before backgrounds) reads as the
  // backgrounds that look like it, until they're saved in its place.
  const before = backgroundsFromSurfaces(
    (value as { surfaces?: unknown } | null)?.surfaces,
    normalizeHex(v.seed) ?? DEFAULT_PREFERENCES.seed,
  );
  const d = DEFAULT_PREFERENCES;
  const quiet = (v.quietHours ?? {}) as Partial<Preferences['quietHours']>;
  const digest = (v.digest ?? {}) as Partial<Preferences['digest']>;
  const shortcuts: Preferences['shortcuts'] = {};
  if (v.shortcuts && typeof v.shortcuts === 'object') {
    for (const [id, binding] of Object.entries(v.shortcuts)) {
      if (binding === null || typeof binding === 'string') {
        shortcuts[movedCommandId(id) as CommandId] = binding;
      }
    }
  }
  return {
    openAtLogin: bool(v.openAtLogin, d.openAtLogin),
    spotlightShortcut: oneOf(
      v.spotlightShortcut,
      ['off', 'Alt+Space', 'Control+Space', 'Shift+CommandOrControl+Space'],
      d.spotlightShortcut,
    ),
    openTo: oneOf(
      // The Rules page was called Flow.
      v.openTo === 'flow' ? 'rules' : v.openTo,
      ['last', 'needs-me', 'my-work', 'week', 'rules'],
      d.openTo,
    ),
    showInMenuBar: bool(v.showInMenuBar, d.showInMenuBar),
    dockBadge: oneOf(v.dockBadge, ['needs_me', 'unread', 'off'], d.dockBadge),
    weekStartsOn: oneOf(v.weekStartsOn, [0, 1, 2, 3, 4, 5, 6], d.weekStartsOn),
    timeFormat: oneOf(v.timeFormat, ['24h', '12h'], d.timeFormat),
    workingHours: range(v.workingHours, d.workingHours),
    breakMinutes: oneOf(
      v.breakMinutes,
      [0, 30, 45, 60, 90] as const,
      d.breakMinutes,
    ),
    worklogStepMinutes: oneOf(
      v.worklogStepMinutes,
      [1, 5, 10, 15, 30] as const,
      d.worklogStepMinutes,
    ),
    autoFitDrafts: bool(v.autoFitDrafts, d.autoFitDrafts),
    builtinKeepLoadedMinutes: oneOf(
      v.builtinKeepLoadedMinutes,
      [0, 2, 5, 10, 30, 60] as const,
      d.builtinKeepLoadedMinutes,
    ),
    weightCommit: oneOf(v.weightCommit, WEIGHTS, d.weightCommit),
    weightComment: oneOf(v.weightComment, WEIGHTS, d.weightComment),
    weightStatus: oneOf(v.weightStatus, WEIGHTS, d.weightStatus),
    weightCreated: oneOf(v.weightCreated, WEIGHTS, d.weightCreated),
    weightAssigned: oneOf(v.weightAssigned, WEIGHTS, d.weightAssigned),
    weightHandoff: oneOf(v.weightHandoff, WEIGHTS, d.weightHandoff),
    weightField: oneOf(v.weightField, WEIGHTS, d.weightField),
    draftIgnoredFields:
      typeof v.draftIgnoredFields === 'string'
        ? v.draftIgnoredFields
        : d.draftIgnoredFields,
    draftExcluded:
      typeof v.draftExcluded === 'string' ? v.draftExcluded : d.draftExcluded,
    // Nobody works no days: an empty list is the default.
    workingDays: days(v.workingDays, []).length
      ? days(v.workingDays, [])
      : d.workingDays,
    daysOff: normalizeDaysOff(v.daysOff),
    autoUpdate: bool(v.autoUpdate, d.autoUpdate),
    seed: normalizeHex(v.seed) ?? d.seed,
    darkBackground: normalizeHex(v.darkBackground) ?? before.dark,
    lightBackground: normalizeHex(v.lightBackground) ?? before.light,
    contrast: level(v.contrast, d.contrast),
    panelTone: oneOf(
      v.panelTone,
      ['darker', 'same', 'lighter'] as const,
      d.panelTone,
    ),
    // A frame colour saved per mode (`darkFrame`, before the custom frame)
    // turns it on with that colour.
    customFrame: bool(
      v.customFrame,
      !!normalizeHex((value as { darkFrame?: unknown } | null)?.darkFrame),
    ),
    frameBackground:
      normalizeHex(v.frameBackground) ??
      normalizeHex((value as { darkFrame?: unknown } | null)?.darkFrame) ??
      d.frameBackground,
    frameAccent:
      normalizeHex(v.frameAccent) ?? normalizeHex(v.seed) ?? d.frameAccent,
    frameContrast: level(v.frameContrast, d.frameContrast),
    frameOpacity: level(v.frameOpacity, d.frameOpacity),
    clay: bool(v.clay, d.clay),
    // 13 (before 12 became the default) reads as 12.
    fontSize: oneOf(v.fontSize, [12, 14] as const, d.fontSize),
    sidebarEpics: bool(v.sidebarEpics, d.sidebarEpics),
    tabsKeptAlive:
      typeof v.tabsKeptAlive === 'number' && Number.isFinite(v.tabsKeptAlive)
        ? Math.min(10, Math.max(1, Math.round(v.tabsKeptAlive)))
        : d.tabsKeptAlive,
    windowFrame: oneOf(
      v.windowFrame,
      ['auto', 'app', 'system'] as const,
      d.windowFrame,
    ),
    threadOldestFirst: bool(v.threadOldestFirst, d.threadOldestFirst),
    worklogsMineOnly: bool(v.worklogsMineOnly, d.worklogsMineOnly),
    // `notifications: false` (before Notify for) reads as Nothing.
    notifyFor:
      v.notifyFor === undefined &&
      (value as { notifications?: unknown } | null)?.notifications === false
        ? 'off'
        : oneOf(v.notifyFor, ['inbox', 'rules', 'off'], d.notifyFor),
    sound: oneOf(v.sound, ['off', 'subtle', 'default'], d.sound),
    quietHours: {
      ...range(quiet, d.quietHours),
      enabled: bool(quiet.enabled, d.quietHours.enabled),
      weekends: bool(quiet.weekends, d.quietHours.weekends),
    },
    digest: {
      enabled: bool(digest.enabled, d.digest.enabled),
      days: days(digest.days, d.digest.days),
      at: isTime(digest.at) ? digest.at : d.digest.at,
    },
    shortcuts,
    syncEveryMinutes: oneOf(
      v.syncEveryMinutes,
      [1, 5, 15, 30, 60] as const,
      d.syncEveryMinutes,
    ),
    syncOnWake: bool(v.syncOnWake, d.syncOnWake),
    // Was "Keep run history for", the one window it now replaces.
    keepDays: oneOf(
      v.keepDays ?? (v as { rulesHistoryDays?: unknown }).rulesHistoryDays,
      [7, 14, 30, 90] as const,
      d.keepDays,
    ),
    rulesRunAfterSync: bool(v.rulesRunAfterSync, d.rulesRunAfterSync),
    testField:
      typeof v.testField === 'string' && v.testField ? v.testField : null,
    testTemplate:
      typeof v.testTemplate === 'string' && v.testTemplate.trim()
        ? v.testTemplate
        : null,
    cacheAttachments: bool(v.cacheAttachments, d.cacheAttachments),
    attachmentsMaxMB: oneOf(
      v.attachmentsMaxMB,
      [250, 500, 1000, 2000] as const,
      d.attachmentsMaxMB,
    ),
    crashReports: bool(v.crashReports, d.crashReports),
    mcpMode: oneOf(v.mcpMode, ['off', 'read', 'read-write'], d.mcpMode),
    mcpPort:
      Number.isInteger(v.mcpPort) &&
      (v.mcpPort as number) >= 1024 &&
      (v.mcpPort as number) <= 65535
        ? (v.mcpPort as number)
        : d.mcpPort,
    mcpAskBeforeWrite: bool(v.mcpAskBeforeWrite, d.mcpAskBeforeWrite),
    mcpAllowJql: bool(v.mcpAllowJql, d.mcpAllowJql),
    mcpDisabledTools: Array.isArray(v.mcpDisabledTools)
      ? [
          ...new Set(
            v.mcpDisabledTools
              .filter(
                (name): name is string => typeof name === 'string' && !!name,
              )
              // The skills_ tools were recipes_.
              .map((name) => name.replace(/^recipes_/, 'skills_')),
          ),
        ]
      : d.mcpDisabledTools,
    pluginAccess: pluginAccessOf(v.pluginAccess),
    agentDefault: isAgentTarget(v.agentDefault)
      ? v.agentDefault
      : d.agentDefault,
    claudeCodeIn: oneOf(
      v.claudeCodeIn,
      ['desktop', 'terminal'],
      d.claudeCodeIn,
    ),
    composerSendTo:
      v.composerSendTo === 'assistant' || isAgentTarget(v.composerSendTo)
        ? v.composerSendTo
        : d.composerSendTo,
    assistant: assistant(v.assistant),
    // Earlier versions stored `repos` (one folder per project) instead.
    repositories: repositories(
      v.repositories,
      repos((v as Record<string, unknown>).repos),
    ),
    branchName: oneOf(
      v.branchName,
      ['{key}-{title}', '{type}/{key}-{title}', '{key}'] as const,
      d.branchName,
    ),
    // A playbook's id, or '' for none; one since removed offers nothing.
    branchPlaybook:
      typeof v.branchPlaybook === 'string'
        ? v.branchPlaybook
        : d.branchPlaybook,
    mergePlaybook:
      typeof v.mergePlaybook === 'string' ? v.mergePlaybook : d.mergePlaybook,
    // As typed: read through `commitEmailsOf`.
    commitEmails:
      typeof v.commitEmails === 'string' ? v.commitEmails : d.commitEmails,
    projectRepos: projectRepos(v.projectRepos),
    quickActions: quickActions(v.quickActions),
    useCode: bool(v.useCode, d.useCode),
    assistantAccess: oneOf(
      v.assistantAccess,
      ['read', 'read-write'],
      d.assistantAccess,
    ),
    assistantAskBeforeWrite: bool(
      v.assistantAskBeforeWrite,
      d.assistantAskBeforeWrite,
    ),
  };
}

// ── Registry ──────────────────────────────────────────────────────────────

export type SettingsSectionId =
  | 'general'
  | 'appearance'
  | 'notifications'
  | 'keyboard'
  | 'advanced'
  | 'jira'
  | 'projects'
  | 'flow'
  | 'timesheet'
  | 'repositories'
  | 'assistant'
  | 'model'
  | 'integrations'
  | 'plugins'
  | 'data'
  | 'about'
  /** Opened from About › Licenses; not in the nav. */
  | 'licenses';

export interface SettingOption<V = unknown> {
  label: string;
  value: V;
}

export type SettingControl =
  | { type: 'toggle'; pref: PreferenceKey }
  | { type: 'select'; pref: PreferenceKey; options: SettingOption[] }
  | { type: 'segmented'; pref: PreferenceKey; options: SettingOption[] }
  /** workingHours: a start–end pair. */
  | { type: 'time-range'; pref: 'workingHours' }
  /** workingDays: a chip per weekday. */
  | { type: 'weekdays'; pref: 'workingDays' }
  /** daysOff: the list of days and ranges, with Add and Remove. */
  | { type: 'days-off'; pref: 'daysOff' }
  /** The calendar feed (store `calendar.feed`): its URL, or how its last read went. */
  | { type: 'calendar-feed'; part: 'url' | 'status' }
  /** quietHours: on/off, start–end, weekends. */
  | { type: 'quiet-hours'; pref: 'quietHours' }
  /** digest: on/off, days, time. */
  | { type: 'schedule'; pref: 'digest' }
  /** The theme cards (store `app.theme`). */
  | { type: 'themes' }
  /** The theme's colour (preference `seed`): presets and any colour. */
  | { type: 'seed'; pref?: 'seed' | 'frameAccent' }
  /** A mode's background (`darkBackground`, `lightBackground`): presets and any colour. */
  | { type: 'background'; mode: BackgroundMode }
  /** The custom window frame's colour (preference `frameBackground`). */
  | { type: 'frame' }
  /** A 0 to 100 level by dragging (a contrast). */
  | { type: 'slider'; pref: 'contrast' | 'frameContrast' | 'frameOpacity' }
  /** The Jira account card. */
  | { type: 'account' }
  /** The keymap editor: every bindable command, grouped. */
  | { type: 'shortcuts' }
  /** The search operators reference (shared/issue-search.ts). */
  /** Shows the Licenses page (the open-source packages Relay ships with). */
  | { type: 'licenses' }
  /** The MCP server's state (store `mcp.status`): listening, port, error. */
  | { type: 'mcp-status' }
  /** The version, the latest release and getting it (store `app.update`). */
  | { type: 'update' }
  /** MCP clients: one row each (copy config, regenerate, remove) and Add client. */
  | { type: 'mcp-clients' }
  /**
   * The tools MCP clients get (preference `mcpDisabledTools`), ticked on or
   * off, grouped by mode (store `mcp.status`'s `tools`).
   */
  | { type: 'mcp-tools' }
  /** Every plugin (store `plugins.list`): what it does and asks for, Off / Read / Read & write. */
  | { type: 'plugins' }
  /** A whole number (e.g. a port). */
  | { type: 'number'; pref: PreferenceKey; min: number; max: number }
  /** The testing instructions field picker (site fields). */
  | { type: 'field-picker'; pref: 'testField' }
  | { type: 'text'; pref: PreferenceKey; placeholder?: string }
  /** Runs a command; `detail` names a live value the modal shows (`dbSize`, `lastSync`, `version`). */
  | {
      type: 'button';
      label: string;
      command: PlainCommandId;
      detail?: SettingDetail;
    }
  | {
      type: 'buttons';
      buttons: { label: string; command: PlainCommandId }[];
      detail?: SettingDetail;
    }
  | { type: 'danger'; label: string; command: PlainCommandId; confirm: string }
  /** Clear data…: a checklist of CLEAR_DATA, then `settings.clearData`. */
  | { type: 'clear-data' }
  /** Navigates somewhere (a page id for `nav.open`). */
  | { type: 'link'; label: string; page: string }
  /** Read-only text, from a live value. */
  | { type: 'value'; detail: SettingDetail }
  /**
   * One part of the Assistant's model (preference `assistant`, the
   * keychain's API key, `assistant.testConnection`).
   */
  | { type: 'assistant'; part: AssistantPart }
  /**
   * Linked repositories (preference `repositories`): one row each with its
   * name and folder, and Add.
   */
  | { type: 'repos' }
  /**
   * Followed projects (store `projects.followed`, `projects.setFollowed`):
   * every project the user can browse, a search, All and None.
   */
  | { type: 'projects' };

/** What an `assistant` row shows or edits. */
export type AssistantPart =
  | 'provider'
  | 'baseUrl'
  | 'model'
  | 'apiKey'
  | 'status'
  | 'privacy'
  /** How long its answers take: a histogram of the model in use's. */
  | 'timings'
  /** The quick actions checklist: drag to reorder, needs code, Custom prompt…. */
  | 'quickActions'
  /** Search's embedding model's download (docs/plans/hybrid-search.md). */
  | 'searchModel';

/** Live values the modal reads from the `settingsInfo` query. */
export type SettingDetail =
  | 'dbSize'
  | 'attachmentCache'
  | 'lastSync'
  | 'version'
  | 'ruleCount'
  | 'none';

export interface SettingRow {
  /** Stable id: `<section>.<name>`. */
  id: string;
  label: string;
  /** The ⌘K entry ("Settings › …") when the label alone reads wrong there. */
  paletteLabel?: string;
  description?: string;
  control: SettingControl;
  /** False: the feature doesn't exist yet; shown disabled, "Coming soon". */
  available?: false;
  /**
   * Shown only while this switch is on (a custom frame's colours), or
   * `glass`: only where the window can show the system's frosted glass.
   */
  shownWhen?: 'customFrame' | 'glass';
}

export interface SettingsGroup {
  title: string;
  rows: SettingRow[];
  /** A quiet line beside the title ("drag to reorder"). */
  note?: string;
}

export interface SettingsSection {
  id: SettingsSectionId;
  title: string;
  description: string;
  groups: SettingsGroup[];
}

export const SETTINGS_NAV: {
  name: string;
  sections: SettingsSectionId[];
}[] = [
  {
    name: 'App',
    sections: [
      'general',
      'appearance',
      'notifications',
      'keyboard',
      'advanced',
    ],
  },
  {
    name: 'Jira',
    sections: ['jira', 'projects', 'flow', 'timesheet', 'repositories'],
  },
  {
    name: 'Assistant',
    sections: ['assistant', 'model', 'integrations', 'plugins'],
  },
  { name: 'Data', sections: ['data', 'about'] },
];

export const SETTINGS: SettingsSection[] = [
  {
    id: 'general',
    title: 'General',
    description: 'How Relay starts and behaves on your computer.',
    groups: [
      {
        title: 'Startup',
        rows: [
          {
            id: 'general.openAtLogin',
            label: 'Open at login',
            description: 'Start in the background when you log in.',
            control: { type: 'toggle', pref: 'openAtLogin' },
          },
          {
            id: 'general.spotlightShortcut',
            label: 'Search from anywhere',
            paletteLabel: 'Global search shortcut',
            description:
              'Opens Go to issue over any app, while Relay runs: comments, operators and all.',
            control: {
              type: 'segmented',
              pref: 'spotlightShortcut',
              options: [
                { label: 'Off', value: 'off' },
                { label: '⌥Space', value: 'Alt+Space' },
                { label: '⌃Space', value: 'Control+Space' },
                { label: '⇧⌘Space', value: 'Shift+CommandOrControl+Space' },
              ],
            },
          },
          {
            id: 'general.openTo',
            label: 'Open to',
            description: 'The screen you see first.',
            control: {
              type: 'select',
              pref: 'openTo',
              options: [
                { label: 'Where you left off', value: 'last' },
                { label: 'Inbox', value: 'needs-me' },
                { label: 'My work', value: 'my-work' },
                { label: 'Timesheet', value: 'week' },
                { label: 'Rules', value: 'rules' },
              ],
            },
          },
          {
            id: 'general.showInMenuBar',
            label: 'Show in menu bar',
            description: 'A tray icon with the Inbox count.',
            control: { type: 'toggle', pref: 'showInMenuBar' },
            available: false,
          },
          {
            id: 'general.dockBadge',
            label: 'Dock badge',
            description: 'What the number on the app icon counts.',
            control: {
              type: 'select',
              pref: 'dockBadge',
              options: [
                { label: 'Unread in Inbox', value: 'unread' },
                { label: 'All of Inbox', value: 'needs_me' },
                { label: 'Off', value: 'off' },
              ],
            },
          },
        ],
      },
      {
        title: 'Region',
        rows: [
          {
            id: 'general.weekStartsOn',
            label: 'Week starts on',
            description: 'Used by the Timesheet and worklog totals.',
            control: {
              type: 'select',
              pref: 'weekStartsOn',
              options: [1, 0, 6].map((d) => ({
                label: DAY_NAMES[d],
                value: d,
              })),
            },
          },
          {
            id: 'general.timeFormat',
            label: 'Time format',
            control: {
              type: 'segmented',
              pref: 'timeFormat',
              options: [
                { label: '24h', value: '24h' },
                { label: '12h', value: '12h' },
              ],
            },
          },
          {
            id: 'general.workingHours',
            label: 'Working hours',
            description: 'Gaps outside these hours are never suggested.',
            control: { type: 'time-range', pref: 'workingHours' },
          },
          {
            id: 'general.breakMinutes',
            label: 'Break',
            description:
              'Taken within working hours; the rest is a working day, the Timesheet’s target and the rules’ working day.',
            control: {
              type: 'select',
              pref: 'breakMinutes',
              options: [
                { label: 'None', value: 0 },
                { label: '30 min', value: 30 },
                { label: '45 min', value: 45 },
                { label: '1h', value: 60 },
                { label: '1h 30', value: 90 },
              ],
            },
          },
          {
            id: 'general.workingDays',
            label: 'Working days',
            description: 'The days of the week you work.',
            control: { type: 'weekdays', pref: 'workingDays' },
          },
        ],
      },
      {
        title: 'Days off',
        rows: [
          {
            id: 'general.daysOff',
            label: 'Days off',
            description: 'Holidays and leave: not working days.',
            control: { type: 'days-off', pref: 'daysOff' },
          },
          {
            id: 'general.calendarFeed',
            label: 'Calendar feed',
            description:
              'Your calendar’s private iCal address (Google: Secret address in iCal format; Outlook: a published calendar’s ICS link). Days it shows you out of office are days off.',
            control: { type: 'calendar-feed', part: 'url' },
          },
          {
            id: 'general.calendarFeedStatus',
            label: 'Out of office',
            description: 'Read hourly and when you Refresh.',
            control: { type: 'calendar-feed', part: 'status' },
          },
        ],
      },
      {
        title: 'Updates',
        rows: [
          {
            id: 'general.autoUpdate',
            label: 'Check for updates automatically',
            description:
              'At startup and every few hours, from GitHub. Nothing downloads until you ask.',
            control: { type: 'toggle', pref: 'autoUpdate' },
          },
          {
            id: 'general.version',
            paletteLabel: 'Check for Updates',
            label: 'Version',
            control: { type: 'update' },
          },
        ],
      },
    ],
  },
  {
    id: 'appearance',
    title: 'Appearance',
    description: 'Theme and what the sidebar shows.',
    groups: [
      {
        title: 'Theme',
        rows: [
          {
            id: 'appearance.theme',
            paletteLabel: 'Theme',
            label: 'Theme',
            control: { type: 'themes' },
          },
          {
            id: 'appearance.seed',
            label: 'Colour',
            paletteLabel: 'Theme colour',
            description:
              'Selection, primary buttons and highlights, as picked: light colours take dark text.',
            control: { type: 'seed' },
          },
          {
            id: 'appearance.darkBackground',
            label: 'Dark background',
            paletteLabel: 'Theme dark background',
            description:
              'Dark’s deepest tone, from pure black up: sidebars, pages and cards step lighter from it.',
            control: { type: 'background', mode: 'dark' },
          },
          {
            id: 'appearance.lightBackground',
            label: 'Light background',
            paletteLabel: 'Theme light background',
            description:
              'Light’s page, from white down: the sidebar and panels step darker from it.',
            control: { type: 'background', mode: 'light' },
          },
          {
            id: 'appearance.contrast',
            label: 'Contrast',
            paletteLabel: 'Theme contrast',
            description:
              'How far sidebars, pages, cards and lines stand from the background, and quieter text with them.',
            control: { type: 'slider', pref: 'contrast' },
          },
          {
            id: 'appearance.panelTone',
            label: 'Right panel',
            paletteLabel: 'Theme right panel',
            description:
              'The panel beside the page: a step darker, the same, or a step lighter.',
            control: {
              type: 'segmented',
              pref: 'panelTone',
              options: [
                { label: 'Darker', value: 'darker' },
                { label: 'Same', value: 'same' },
                { label: 'Lighter', value: 'lighter' },
              ],
            },
          },
          {
            id: 'appearance.customFrame',
            label: 'Custom window frame',
            paletteLabel: 'Theme custom window frame',
            description:
              'The title row, sidebar and status bar in colours of their own; their text and icons follow.',
            control: { type: 'toggle', pref: 'customFrame' },
          },
          {
            id: 'appearance.frameBackground',
            label: 'Frame background',
            paletteLabel: 'Theme frame background',
            control: { type: 'frame' },
            shownWhen: 'customFrame',
          },
          {
            id: 'appearance.frameAccent',
            label: 'Frame accent',
            paletteLabel: 'Theme frame accent',
            description: 'The selected row and the shown tab in the frame.',
            control: { type: 'seed', pref: 'frameAccent' },
            shownWhen: 'customFrame',
          },
          {
            id: 'appearance.frameContrast',
            label: 'Frame contrast',
            paletteLabel: 'Theme frame contrast',
            control: { type: 'slider', pref: 'frameContrast' },
            shownWhen: 'customFrame',
          },
          {
            id: 'appearance.frameOpacity',
            label: 'Frame opacity',
            paletteLabel: 'Theme frame opacity',
            description:
              'Below full, the title row, sidebar and status bar turn to tinted frosted glass over what’s behind the window.',
            control: { type: 'slider', pref: 'frameOpacity' },
            shownWhen: 'glass',
          },
          {
            id: 'appearance.clay',
            label: 'Clay',
            paletteLabel: 'Theme Clay',
            description:
              'Soft raised surfaces and sunken fields instead of lines, rounder corners and pills.',
            control: { type: 'toggle', pref: 'clay' },
          },
        ],
      },
      {
        title: 'Interface',
        rows: [
          {
            id: 'appearance.fontSize',
            label: 'Font size',
            control: {
              type: 'segmented',
              pref: 'fontSize',
              options: [12, 14].map((n) => ({
                label: String(n),
                value: n,
              })),
            },
          },
          {
            id: 'appearance.sidebarEpics',
            label: 'Show projects and epics in the sidebar',
            control: { type: 'toggle', pref: 'sidebarEpics' },
          },
        ],
      },
    ],
  },
  {
    id: 'notifications',
    title: 'Notifications',
    description:
      'When the app is allowed to interrupt you. What counts as worth it is decided by your rules.',
    groups: [
      {
        title: 'Desktop',
        rows: [
          {
            id: 'notifications.notifyFor',
            label: 'Notify for',
            description:
              'Inbox items: whatever reaches Inbox, and rules with a Notify action.',
            control: {
              type: 'select',
              pref: 'notifyFor',
              options: [
                { label: 'Inbox items', value: 'inbox' },
                { label: 'Only Notify rules', value: 'rules' },
                { label: 'Nothing', value: 'off' },
              ],
            },
          },
          {
            id: 'notifications.sound',
            label: 'Sound',
            control: {
              type: 'select',
              pref: 'sound',
              options: [
                { label: 'Off', value: 'off' },
                { label: 'Subtle', value: 'subtle' },
                { label: 'Default', value: 'default' },
              ],
            },
          },
          {
            id: 'notifications.quietHours',
            label: 'Quiet hours',
            description: 'Notifications wait, then arrive as one summary.',
            control: { type: 'quiet-hours', pref: 'quietHours' },
          },
          {
            id: 'notifications.digest',
            label: 'Morning digest',
            description: 'One summary instead of overnight pings.',
            control: { type: 'schedule', pref: 'digest' },
          },
        ],
      },
      {
        title: 'Rules',
        rows: [
          {
            id: 'notifications.rules',
            label: 'Notification rules',
            description:
              'What reaches Inbox and what notifies lives on the Rules page.',
            control: { type: 'link', label: 'Open rules', page: 'rules' },
          },
        ],
      },
    ],
  },
  {
    id: 'keyboard',
    title: 'Keyboard shortcuts',
    description: 'Click a shortcut to record a new one.',
    groups: [
      {
        title: '',
        rows: [
          {
            id: 'keyboard.shortcuts',
            paletteLabel: 'Keyboard shortcuts',
            label: 'Shortcuts',
            control: { type: 'shortcuts' },
          },
        ],
      },
    ],
  },
  {
    id: 'advanced',
    title: 'Advanced',
    description: 'How the window keeps pages and draws its frame.',
    groups: [
      {
        title: 'Tabs',
        rows: [
          {
            id: 'advanced.tabsKeptAlive',
            label: 'Tabs kept ready',
            description:
              'Recently shown tabs stay loaded, so going back to one is instant; the rest reload where you left them. More uses more memory.',
            control: {
              type: 'select',
              pref: 'tabsKeptAlive',
              options: [1, 2, 3, 5, 10].map((n) => ({
                label: n === 1 ? 'Only the shown tab' : `${n} tabs`,
                value: n,
              })),
            },
          },
        ],
      },
      {
        title: 'Window',
        rows: [
          {
            id: 'advanced.windowFrame',
            label: 'Window frame on Linux',
            description:
              'Relay’s own row holds the tabs and the window buttons; the system’s frame adds its title bar above it. Applies to new windows.',
            control: {
              type: 'select',
              pref: 'windowFrame',
              options: [
                { label: 'Automatic', value: 'auto' },
                { label: 'Relay’s', value: 'app' },
                { label: 'The system’s', value: 'system' },
              ],
            },
          },
        ],
      },
    ],
  },
  {
    id: 'jira',
    title: 'Account & sync',
    description: 'Your Atlassian connection and how often Jira is checked.',
    groups: [
      {
        title: 'Account',
        rows: [
          {
            id: 'jira.account',
            paletteLabel: 'Jira account',
            label: 'Account',
            control: { type: 'account' },
          },
        ],
      },
      {
        title: 'Sync',
        rows: [
          {
            id: 'jira.syncEvery',
            label: 'Sync every',
            description:
              'Opening a page or the window still syncs what it shows.',
            control: {
              type: 'select',
              pref: 'syncEveryMinutes',
              options: [1, 5, 15, 30, 60].map((n) => ({
                label: n === 60 ? '1 hour' : `${n} minute${n === 1 ? '' : 's'}`,
                value: n,
              })),
            },
          },
          {
            id: 'jira.syncOnWake',
            label: 'Sync when the computer wakes',
            control: { type: 'toggle', pref: 'syncOnWake' },
          },
          {
            id: 'jira.keepDays',
            label: 'Keep history for',
            description:
              'Done issues, activity, rule runs and unviewed images. Inbox items stay until you clear them.',
            control: {
              type: 'select',
              pref: 'keepDays',
              options: [7, 14, 30, 90].map((n) => ({
                label: `${n} days`,
                value: n,
              })),
            },
          },
          {
            id: 'jira.lastSync',
            paletteLabel: 'Sync now',
            label: 'Last sync',
            control: {
              type: 'button',
              label: 'Sync now',
              command: 'issues.refresh',
              detail: 'lastSync',
            },
          },
        ],
      },
    ],
  },
  {
    id: 'timesheet',
    title: 'Timesheet',
    description: 'How timesheet drafts share out a day from your activity.',
    groups: [
      {
        title: 'Drafts',
        rows: [
          {
            id: 'timesheet.worklogStepMinutes',
            label: 'Worklog steps',
            description:
              'Time logged or changed here rounds up to a whole step, never past the working day; so do timesheet drafts. Worklogs already in Jira keep theirs.',
            control: {
              type: 'select',
              pref: 'worklogStepMinutes',
              options: [
                { label: 'Any minute', value: 1 },
                { label: '5 min', value: 5 },
                { label: '10 min', value: 10 },
                { label: '15 min', value: 15 },
                { label: '30 min', value: 30 },
              ],
            },
          },
          {
            id: 'timesheet.autoFitDrafts',
            label: 'Auto-fit drafts',
            description:
              'Moving or resizing a draft shares what’s left of its day among the drafts you haven’t changed. Drafts you changed stay as they are, even when you generate again.',
            control: { type: 'toggle', pref: 'autoFitDrafts' },
          },
          {
            id: 'timesheet.draftExcluded',
            label: 'Never draft time for',
            description:
              'Projects or issues, comma-separated: SUPPORT is every SUPPORT issue, PAY-12 just that one.',
            control: {
              type: 'text',
              pref: 'draftExcluded',
              placeholder: 'SUPPORT, PAY-12',
            },
          },
          {
            id: 'timesheet.draftIgnoredFields',
            label: 'Ignore changes to',
            description:
              'Fields, comma-separated, whose changes are no signal.',
            control: {
              type: 'text',
              pref: 'draftIgnoredFields',
              placeholder: 'Rank, Sprint',
            },
          },
        ],
      },
      {
        title: 'Signal weights',
        note: 'a day’s time is shared by these',
        rows: [
          {
            id: 'timesheet.weightCommit',
            label: 'Commit',
            paletteLabel: 'Commit weight',
            description: 'A commit of yours naming the issue.',
            control: {
              type: 'select',
              pref: 'weightCommit',
              options: WEIGHT_OPTIONS,
            },
          },
          {
            id: 'timesheet.weightComment',
            label: 'Comment',
            paletteLabel: 'Comment weight',
            description: 'A comment you wrote.',
            control: {
              type: 'select',
              pref: 'weightComment',
              options: WEIGHT_OPTIONS,
            },
          },
          {
            id: 'timesheet.weightStatus',
            label: 'Status move',
            paletteLabel: 'Status move weight',
            description:
              'Each further move the same day counts half the one before.',
            control: {
              type: 'select',
              pref: 'weightStatus',
              options: WEIGHT_OPTIONS,
            },
          },
          {
            id: 'timesheet.weightCreated',
            label: 'Created',
            paletteLabel: 'Created weight',
            description: 'An issue you created.',
            control: {
              type: 'select',
              pref: 'weightCreated',
              options: WEIGHT_OPTIONS,
            },
          },
          {
            id: 'timesheet.weightAssigned',
            label: 'Assigned to you',
            paletteLabel: 'Assigned to you weight',
            description: 'Fades like status moves.',
            control: {
              type: 'select',
              pref: 'weightAssigned',
              options: WEIGHT_OPTIONS,
            },
          },
          {
            id: 'timesheet.weightHandoff',
            label: 'Hand-off',
            paletteLabel: 'Hand-off weight',
            description:
              'Assigning it to someone else; only alongside other work that day. Fades like status moves.',
            control: {
              type: 'select',
              pref: 'weightHandoff',
              options: WEIGHT_OPTIONS,
            },
          },
          {
            id: 'timesheet.weightField',
            label: 'Other field change',
            paletteLabel: 'Other field change weight',
            description: 'Fades like status moves.',
            control: {
              type: 'select',
              pref: 'weightField',
              options: WEIGHT_OPTIONS,
            },
          },
        ],
      },
    ],
  },
  {
    id: 'projects',
    title: 'Projects',
    description:
      'The projects whose work Relay shows, besides your own issues. Triage lists their open issues nobody has.',
    groups: [
      {
        title: 'Followed',
        rows: [
          {
            id: 'projects.followed',
            label: 'Followed projects',
            control: { type: 'projects' },
          },
        ],
      },
    ],
  },
  {
    id: 'flow',
    title: 'Workflow & rules',
    description: 'Rule defaults, testing instructions and import/export.',
    groups: [
      {
        title: 'Rules',
        rows: [
          {
            id: 'flow.runAfterSync',
            label: 'Run rules after sync',
            description: 'Off: rules only run on schedule and on demand.',
            control: { type: 'toggle', pref: 'rulesRunAfterSync' },
          },
          {
            id: 'flow.importExport',
            paletteLabel: 'Import or export rules',
            label: 'Rules',
            control: {
              type: 'buttons',
              buttons: [
                { label: 'Import…', command: 'rules.import' },
                { label: 'Export…', command: 'rules.export' },
              ],
            },
          },
        ],
      },
      {
        title: 'Testing instructions',
        rows: [
          {
            id: 'flow.testField',
            paletteLabel: 'Testing instructions field',
            label: 'Field',
            description: 'Used by the Testing instructions condition.',
            control: { type: 'field-picker', pref: 'testField' },
          },
          {
            id: 'flow.testTemplate',
            paletteLabel: 'Testing instructions template',
            label: 'Template text',
            description:
              'Instructions still equal to this count as not filled. Empty: learned from your issues.',
            control: {
              type: 'text',
              pref: 'testTemplate',
              placeholder: 'Learned from your issues',
            },
          },
        ],
      },
    ],
  },
  {
    id: 'assistant',
    title: 'Assistant',
    description:
      'What the Assistant offers you by default. Everything here can be changed per chat.',
    groups: [
      {
        title: 'Quick actions',
        note: 'drag to reorder',
        rows: [
          {
            id: 'assistant.quickActions',
            label: 'Quick actions',
            paletteLabel: 'Assistant quick actions',
            control: { type: 'assistant', part: 'quickActions' },
          },
        ],
      },
      {
        title: 'Code',
        rows: [
          {
            id: 'assistant.useCode',
            label: 'Use code from repositories',
            description:
              'Lets answers and drafts read branches, commits and files linked to the issue.',
            control: { type: 'toggle', pref: 'useCode' },
          },
        ],
      },
      {
        title: 'Changes',
        rows: [
          {
            id: 'assistant.access',
            label: 'Assistant can',
            paletteLabel: 'Assistant access',
            description:
              'Read & write lets it make timesheet drafts, change issues, comment, log work and triage Inbox, as an MCP client with write access can.',
            control: {
              type: 'segmented',
              pref: 'assistantAccess',
              options: [
                { label: 'Read', value: 'read' },
                { label: 'Read & write', value: 'read-write' },
              ],
            },
          },
          {
            id: 'assistant.askBeforeWrite',
            label: 'Ask before changes',
            description:
              'Its changes wait in Inbox for your OK. Timesheet drafts and triage run directly: drafts stay here until you accept them.',
            control: { type: 'toggle', pref: 'assistantAskBeforeWrite' },
          },
        ],
      },
    ],
  },
  {
    id: 'model',
    title: 'Model',
    description: 'The assistant is optional. Everything else works without it.',
    groups: [
      {
        title: 'Assistant',
        rows: [
          {
            id: 'model.provider',
            label: 'Provider',
            paletteLabel: 'Assistant provider',
            description:
              'Claude or OpenAI (GPT, Codex) with your API key, or any server with an OpenAI-compatible API, on this computer or remote. Off turns the Assistant off.',
            control: { type: 'assistant', part: 'provider' },
          },
        ],
      },
      {
        title: 'Connection',
        rows: [
          {
            id: 'model.baseUrl',
            label: 'Endpoint',
            paletteLabel: 'Model endpoint',
            description:
              'The server’s OpenAI-compatible base URL, usually ending in /v1.',
            control: { type: 'assistant', part: 'baseUrl' },
          },
          {
            id: 'model.model',
            label: 'Model',
            paletteLabel: 'Model name',
            control: { type: 'assistant', part: 'model' },
          },
          {
            id: 'model.apiKey',
            label: 'API key',
            paletteLabel: 'Model API key',
            control: { type: 'assistant', part: 'apiKey' },
          },
          {
            id: 'model.status',
            label: 'Status',
            paletteLabel: 'Test model connection',
            control: { type: 'assistant', part: 'status' },
          },
          {
            id: 'model.privacy',
            label: 'What leaves this computer',
            control: { type: 'assistant', part: 'privacy' },
          },
        ],
      },
      {
        title: 'Search',
        rows: [
          {
            id: 'model.searchModel',
            label: 'Search by meaning',
            paletteLabel: 'Search model',
            description:
              'A small model (35 MB) that lets knowledge search find passages by meaning as well as words, on this computer. Works with any provider, or none.',
            control: { type: 'assistant', part: 'searchModel' },
          },
        ],
      },
      {
        title: 'Speed',
        rows: [
          {
            id: 'model.builtinKeepLoaded',
            label: 'Keep Built-in loaded',
            paletteLabel: 'Keep Built-in model loaded',
            description:
              'After an answer, a Built-in model stays in memory this long so the next answer starts at once; it unloads when it’s idle longer. About 5 GB while loaded.',
            control: {
              type: 'select',
              pref: 'builtinKeepLoadedMinutes',
              options: [
                { label: 'Unload after each answer', value: 0 },
                { label: '2 min', value: 2 },
                { label: '5 min', value: 5 },
                { label: '10 min', value: 10 },
                { label: '30 min', value: 30 },
                { label: '1 hour', value: 60 },
              ],
            },
          },
          {
            id: 'model.timings',
            label: 'Answer times',
            paletteLabel: 'Model answer times',
            description:
              'How long the model in use took to answer lately, whole turns: compare models or settings.',
            control: { type: 'assistant', part: 'timings' },
          },
        ],
      },
    ],
  },
  {
    id: 'repositories',
    title: 'Repositories',
    description:
      'Your local clones, for this account. Relay reads them and never changes them.',
    groups: [
      {
        title: 'Linked',
        rows: [
          {
            id: 'repositories.repos',
            label: 'Repositories',
            paletteLabel: 'Linked repositories',
            description:
              'Activity and timesheet drafts read your commits in them; the Assistant reads their code (with several, a chat about an issue reads the ones whose branches or commits name it, or asks which).',
            control: { type: 'repos' },
          },
          {
            id: 'repositories.branchName',
            label: 'Branch name',
            description:
              'What Copy Branch Name makes from an issue, its title in lower case with dashes.',
            control: {
              type: 'select',
              pref: 'branchName',
              options: [
                { label: 'PAY-123-fix-refunds', value: '{key}-{title}' },
                {
                  label: 'bug/PAY-123-fix-refunds',
                  value: '{type}/{key}-{title}',
                },
                { label: 'PAY-123', value: '{key}' },
              ],
            },
          },
          {
            id: 'repositories.branchPlaybook',
            label: 'On a new branch',
            description:
              'A branch naming an issue appears in a linked repository: Relay offers to run this playbook on it.',
            control: {
              type: 'select',
              pref: 'branchPlaybook',
              options: [
                { label: 'Offer Start work', value: 'start-work' },
                { label: 'Offer Ready for review', value: 'ready-for-review' },
                { label: 'Offer Done', value: 'done' },
                { label: 'Nothing', value: '' },
              ],
            },
          },
          {
            id: 'repositories.mergePlaybook',
            label: 'On a merge',
            description:
              'An issue’s branch is merged (seen after you pull or fetch): Relay offers to run this playbook on it.',
            control: {
              type: 'select',
              pref: 'mergePlaybook',
              options: [
                { label: 'Offer Ready for review', value: 'ready-for-review' },
                { label: 'Offer Done', value: 'done' },
                { label: 'Offer Start work', value: 'start-work' },
                { label: 'Nothing', value: '' },
              ],
            },
          },
          {
            id: 'repositories.commitEmails',
            label: 'Your commit emails',
            paletteLabel: 'Commit emails',
            description:
              'Comma-separated. Your commits are the ones by these or by the repository’s git user.email; git’s config stays as it is.',
            control: {
              type: 'text',
              pref: 'commitEmails',
              placeholder: 'you@company.com',
            },
          },
        ],
      },
    ],
  },
  {
    id: 'integrations',
    title: 'MCP & integrations',
    description: 'Let agents and other tools use Relay.',
    groups: [
      {
        title: 'MCP server',
        rows: [
          {
            id: 'integrations.mcpMode',
            label: 'Local MCP server',
            paletteLabel: 'MCP server',
            description:
              'Agents like Claude Code, Claude Desktop, Codex and ChatGPT can read issues, triage Inbox and work with rules.',
            control: {
              type: 'segmented',
              pref: 'mcpMode',
              options: [
                { label: 'Off', value: 'off' },
                { label: 'Read', value: 'read' },
                { label: 'Read & write', value: 'read-write' },
              ],
            },
          },
          {
            id: 'integrations.mcpStatus',
            label: 'Status',
            paletteLabel: 'MCP server status',
            control: { type: 'mcp-status' },
          },
          {
            id: 'integrations.mcpAskBeforeWrite',
            label: 'Ask before write tools',
            description:
              'Rule changes from MCP wait in Inbox for your OK. Triage runs directly.',
            control: { type: 'toggle', pref: 'mcpAskBeforeWrite' },
          },
          {
            id: 'integrations.mcpAllowJql',
            label: 'Allow Jira searches',
            paletteLabel: 'MCP: allow Jira searches',
            description:
              'Lets clients run JQL on Jira with your account, beyond the issues stored here.',
            control: { type: 'toggle', pref: 'mcpAllowJql' },
          },
          {
            id: 'integrations.mcpPort',
            label: 'Port',
            paletteLabel: 'MCP port',
            description: 'Local only (127.0.0.1).',
            control: { type: 'number', pref: 'mcpPort', min: 1024, max: 65535 },
          },
        ],
      },
      {
        title: 'Clients',
        rows: [
          {
            id: 'integrations.mcpClients',
            label: 'Clients',
            paletteLabel: 'MCP clients',
            description:
              'Each client gets its own token; remove one to cut it off. ChatGPT’s chats can’t reach a server on this computer; its desktop app uses Relay through Codex.',
            control: { type: 'mcp-clients' },
          },
        ],
      },
      {
        title: 'Tools',
        rows: [
          {
            id: 'integrations.mcpTools',
            label: 'Tools',
            paletteLabel: 'MCP tools',
            description:
              'What clients may call. A tool ticked off isn’t listed to any client; Relay’s Assistant keeps all of them.',
            control: { type: 'mcp-tools' },
          },
        ],
      },
      {
        title: 'Open in',
        rows: [
          {
            id: 'integrations.agentDefault',
            label: 'Default app',
            paletteLabel: 'Open in: default app',
            description:
              'Where Open in…’s shortcut and the issue header’s button start a conversation.',
            control: {
              type: 'select',
              pref: 'agentDefault',
              options: AGENT_TARGETS.map((info) => ({
                label: info.label,
                value: info.target,
              })),
            },
          },
          {
            id: 'integrations.claudeCodeIn',
            label: 'Claude Code opens in',
            paletteLabel: 'Open in: Claude Code opens in',
            description:
              'Claude Desktop’s Code tab, or a terminal running the claude command.',
            control: {
              type: 'segmented',
              pref: 'claudeCodeIn',
              options: [
                { label: 'Claude Desktop', value: 'desktop' },
                { label: 'Terminal', value: 'terminal' },
              ],
            },
          },
        ],
      },
    ],
  },
  {
    id: 'plugins',
    title: 'Plugins',
    description:
      'Add buttons and commands to Relay. A plugin uses Relay’s own buttons and menus, and only does what you let it.',
    groups: [
      {
        title: 'Plugins',
        rows: [
          {
            id: 'plugins.list',
            label: 'Plugins',
            description:
              'Off: it draws nothing and never runs. Read: it reads what Relay has stored. Read & write: it may also change issues.',
            control: { type: 'plugins' },
          },
        ],
      },
    ],
  },
  {
    id: 'data',
    title: 'Data & privacy',
    description: 'Everything is stored on this computer.',
    groups: [
      {
        title: 'Storage',
        rows: [
          {
            id: 'data.database',
            paletteLabel: 'Local database',
            label: 'Local database',
            control: {
              type: 'button',
              label: 'Show in Finder',
              command: 'settings.showDatabase',
              detail: 'dbSize',
            },
          },
          {
            id: 'data.cacheAttachments',
            label: 'Cache attachments',
            description:
              'Keeps images and videos you view for offline viewing. Other files open in Jira.',
            control: { type: 'toggle', pref: 'cacheAttachments' },
          },
          {
            id: 'data.attachmentsMaxMB',
            label: 'Attachment cache limit',
            description: 'The least recently viewed go first.',
            control: {
              type: 'select',
              pref: 'attachmentsMaxMB',
              options: [
                { label: '250 MB', value: 250 },
                { label: '500 MB', value: 500 },
                { label: '1 GB', value: 1000 },
                { label: '2 GB', value: 2000 },
              ],
            },
          },
          {
            id: 'data.attachmentCache',
            label: 'Cached attachments',
            paletteLabel: 'Clear attachment cache',
            control: {
              type: 'buttons',
              detail: 'attachmentCache',
              buttons: [
                {
                  label: 'Clear older than 7 days',
                  command: 'attachments.clearOld',
                },
                { label: 'Clear over 5 MB', command: 'attachments.clearLarge' },
                { label: 'Clear all', command: 'attachments.clearAll' },
              ],
            },
          },
          {
            id: 'data.clearData',
            label: 'Clear data',
            description:
              'Pick what to clear: copies of Jira data download again; your own data is gone.',
            control: { type: 'clear-data' },
          },
        ],
      },
      {
        title: 'Privacy',
        rows: [
          {
            id: 'data.crashReports',
            label: 'Send crash reports',
            description: 'No issue content is ever included.',
            control: { type: 'toggle', pref: 'crashReports' },
            available: false,
          },
        ],
      },
      {
        title: 'Reset',
        rows: [
          {
            id: 'data.reset',
            label: 'Reset all settings',
            description: 'Keeps your Jira connection and rules.',
            control: {
              type: 'danger',
              label: 'Reset…',
              command: 'settings.reset',
              confirm:
                'Reset every setting to its default? Your Jira connection and rules stay.',
            },
          },
          {
            id: 'data.removeAll',
            label: 'Sign out and remove all data',
            control: {
              type: 'danger',
              label: 'Remove…',
              command: 'settings.removeAllData',
              confirm:
                'Sign out of Jira and delete this account’s local data, rules and settings? Other accounts’ data stays.',
            },
          },
        ],
      },
    ],
  },
  {
    id: 'about',
    title: 'About',
    description: 'Relay',
    groups: [
      {
        title: '',
        rows: [
          {
            id: 'about.version',
            paletteLabel: 'About Relay',
            label: 'Version',
            control: { type: 'value', detail: 'version' },
          },
          {
            id: 'about.logs',
            label: 'Logs',
            description: 'For bug reports.',
            control: {
              type: 'button',
              label: 'Show in Finder',
              command: 'settings.showLogs',
            },
          },
          {
            id: 'about.errors',
            label: 'Errors',
            description: 'What failed lately: syncs, writes, the Assistant.',
            control: { type: 'link', label: 'Open errors', page: 'errors' },
          },
          {
            id: 'about.releaseNotes',
            label: 'Release notes',
            description: 'What changed in this version.',
            control: {
              type: 'button',
              label: 'Open',
              command: 'updates.openReleaseNotes',
            },
          },
          {
            id: 'about.reportIssue',
            label: 'Report an issue',
            description: 'A bug or an idea, on GitHub.',
            control: {
              type: 'button',
              label: 'Open',
              command: 'app.reportIssue',
            },
          },
          {
            id: 'about.licenses',
            paletteLabel: 'Open-source licenses',
            label: 'Licenses',
            description: 'The open-source software Relay is built with.',
            control: { type: 'licenses' },
          },
        ],
      },
    ],
  },
  {
    id: 'licenses',
    title: 'Licenses',
    description:
      'Relay is built with these open-source packages, under their own licenses.',
    groups: [],
  },
];

export const settingsSection = (id: SettingsSectionId) =>
  SETTINGS.find((section) => section.id === id) as SettingsSection;

/** The section holding a row (`settings.open`'s target). */
export function sectionOfRow(rowId: string | undefined) {
  if (!rowId) return undefined;
  return SETTINGS.find((section) =>
    section.groups.some((group) => group.rows.some((r) => r.id === rowId)),
  )?.id;
}

/**
 * Settings › Assistant (quick actions, code) only once a model is set up;
 * Model, where it's set up, always shows.
 */
export const sectionShown = (
  id: SettingsSectionId,
  assistant: AssistantSettings,
) => id !== 'assistant' || assistantSetUp(assistant);

/**
 * Rows matching a search, grouped by section, with each row's group title;
 * with `assistant`, only in the sections shown.
 */
export function searchSettings(query: string, assistant?: AssistantSettings) {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const shown = assistant
    ? SETTINGS.filter((section) => sectionShown(section.id, assistant))
    : SETTINGS;
  return shown.flatMap((section) => {
    const rows = section.groups.flatMap((group) =>
      group.rows
        .filter((row) =>
          [row.label, row.description, group.title, section.title].some((t) =>
            (t ?? '').toLowerCase().includes(q),
          ),
        )
        .map((row) => ({ row, group: group.title })),
    );
    return rows.length ? [{ section, rows }] : [];
  });
}

export type SettingsSearchResults = ReturnType<typeof searchSettings>;

/** A search's hits as one group per group of each section, in registry order. */
export function searchGroups(results: SettingsSearchResults) {
  return results.flatMap(({ section, rows }) => {
    const byGroup = new Map<string, SettingRow[]>();
    for (const { row, group } of rows) {
      byGroup.set(group, [...(byGroup.get(group) ?? []), row]);
    }
    return [...byGroup].map(([group, groupRows]) => ({
      section,
      group,
      rows: groupRows,
    }));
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
    description: 'Issues you looked up from ⌘K.',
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
  /** Cached attachment images on disk. */
  attachmentCache: { bytes: number; files: number };
  /** What each Clear data choice would free, in bytes. */
  clearSizes: Record<ClearDataTarget, number>;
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
