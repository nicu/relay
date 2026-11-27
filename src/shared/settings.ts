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
  DEFAULT_ASSISTANT,
  folderName,
  isLocalEndpoint,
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
import type { PlainCommandId } from './commands';
import { MOVED_COMMANDS } from './command-moves';
import type { BindingId } from './keymap';
import { accessLevelOf, type AccessLevel } from './access';
import type { QuickActionPref } from './skills';
import { formatMinutes, formatDays } from './format';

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
   * Search from anywhere's global shortcut (the main window in front with
   * ⌘K open, from any app; its old name kept), as an Electron accelerator;
   * `off`: none.
   */
  spotlightShortcut:
    | 'off'
    | 'Alt+Space'
    | 'Control+Space'
    | 'Shift+CommandOrControl+Space';
  /** `last`: where the window was when the app last closed; else a sidebar page. */
  openTo: OpenTo;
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
  /** The side panel against the page: a step darker, the same, or lighter. */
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
  /** The tab strip shows with one tab too (View › Always Show Tabs); off, it hides then. */
  alwaysShowTabs: boolean;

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
  shortcuts: Partial<Record<BindingId, string | null>>;
  // Account & sync
  /** Five at least: shorter is what Jira rate-limits. */
  syncEveryMinutes: 5 | 15 | 30 | 60;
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
  // Access (docs/security.md › Access; shared/access.ts)
  /** The local MCP server listens (Settings › Access); each client has its own level. */
  mcpServer: boolean;
  mcpPort: number;
  /**
   * Set while this account's MCP clients still have to be lowered to read
   * only (from a server level of Read or Off, before each client carried
   * its own): main does it once, then clears it. Never set from a window.
   */
  mcpClientsCap: 'read' | null;
  /**
   * Set once Relay's Assistant and the MCP clients share one level
   * (`assistantAccess`, Nov 2026): main sets it, the first time, to the
   * lowest each had, so none gets more. Never set from a window.
   */
  assistantsShareAccess: boolean;
  /**
   * "Ask before changes", for everything in Settings › Access (the
   * Assistant, every MCP client): changes to Jira, setup and outside
   * actions wait for the user's OK in the review dialog.
   */
  askBeforeChanges: boolean;
  /**
   * "Allow Jira searches", for everything in Settings › Access: `search_jira`
   * and `issues.jqlSearch` reach Jira itself, beyond what the app has stored.
   */
  allowJiraSearch: boolean;
  /**
   * The sites (hosts) the AI assistants may act on in the user's browser
   * without asking again (the `browser` effect): each added when the user
   * approved a first act there, removed in Settings › Access.
   */
  browserSites: string[];
  /**
   * Tools nobody gets (Settings › Access › Choose tools…), MCP clients and
   * the Assistant alike, by name: listed off, so a tool added later starts on.
   */
  disabledTools: string[];
  // Plugins (docs/plugins.md)
  /**
   * What each plugin may do, by id; one not named is off. Set through
   * `plugins.setAccess`, which keeps it within what the plugin asks for.
   */
  pluginAccess: Record<string, AccessLevel>;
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
  // Quick actions (docs/assistant.md › Quick actions) and reading code
  /**
   * The quick actions checklist in its order, ticked or not; null while the
   * shipped defaults stand (`DEFAULT_QUICK_ACTIONS`). Read with
   * `quickActionRows`.
   */
  quickActions: QuickActionPref[] | null;
  /** Answers and drafts may read the linked repositories. */
  useCode: boolean;
  /**
   * What Relay's Assistant may do with the app's data (Settings › Access):
   * `off` gives it no data tools, `read` (the default) reads and drafts,
   * `read-write` also changes, as an MCP client at that level does.
   */
  assistantAccess: AccessLevel;
}

/** What Open to offers: where you left off, or any sidebar page. */
export type OpenTo =
  | 'last'
  | 'inbox'
  | 'my-work'
  | 'timesheet'
  | 'activity'
  | 'releases'
  | 'rules'
  | 'skills'
  | 'playbooks';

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
  dockBadge: 'unread',
  weekStartsOn: 1,
  timeFormat: '24h',
  workingHours: { start: '09:00', end: '18:00' },
  breakMinutes: 60,
  worklogStepMinutes: 15,
  autoFitDrafts: false,
  builtinKeepLoadedMinutes: 10,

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
  alwaysShowTabs: false,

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
  mcpServer: false,
  mcpPort: 47824,
  mcpClientsCap: null,
  assistantsShareAccess: false,
  askBeforeChanges: true,
  allowJiraSearch: false,
  browserSites: [],
  disabledTools: [],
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
};

const isTime = (value: unknown): value is ClockTime =>
  typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);

const oneOf = <T>(value: unknown, options: readonly T[], fallback: T): T =>
  options.includes(value as T) ? (value as T) : fallback;

const bool = (value: unknown, fallback: boolean) =>
  typeof value === 'boolean' ? value : fallback;

/** Each plugin's access by id, dropping what isn't one. */
function pluginAccessOf(value: unknown): Record<string, AccessLevel> {
  if (typeof value !== 'object' || value === null || Array.isArray(value))
    return {};
  return Object.fromEntries(
    Object.entries(value).filter(
      (entry): entry is [string, AccessLevel] =>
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
 * Rules was `nav.flow`, skills were recipes (`recipes.new`,
 * `assistant.runRecipe`, ...), and the overhaul's renames (`MOVED_COMMANDS`:
 * `issue.copyKey` is `issues.copyKey`). An old id that names another command
 * now (`inbox.toggleRead` was the selection's) takes params, so no saved
 * shortcut means the new one.
 */
export function movedCommandId(id: string): string {
  if (id === 'nav.flow') return 'nav.rules';
  const skill = id.replace(/Recipe/g, 'Skill').replace(/recipe/g, 'skill');
  return MOVED_COMMANDS[skill] ?? skill;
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
  dockBadge: 'account',
  weekStartsOn: 'app',
  timeFormat: 'app',
  workingHours: 'account',
  breakMinutes: 'account',
  worklogStepMinutes: 'account',
  autoFitDrafts: 'account',
  builtinKeepLoadedMinutes: 'app',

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
  alwaysShowTabs: 'account',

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
  mcpServer: 'account',
  mcpPort: 'app',
  mcpClientsCap: 'account',
  assistantsShareAccess: 'account',
  askBeforeChanges: 'account',
  allowJiraSearch: 'account',
  browserSites: 'account',
  disabledTools: 'account',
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
};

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

/**
 * MCP tools' names before Nov 2026 (their aliases went after a release), so
 * a saved list of tools switched off still names the tools they are now.
 */
const OLD_TOOL_NAMES: Readonly<Record<string, string>> = {
  search: 'search_all',
  jql_search: 'search_jira',
  release_readiness: 'get_release_readiness',
  triage_suggestions: 'get_triage_suggestions',
  add_link: 'add_web_link',
  remove_link: 'remove_web_link',
  changes_propose: 'propose_changes',
  get_comments: 'get_issue_comments',
  inbox_mark_read: 'mark_read',
  inbox_mark_unread: 'mark_unread',
  inbox_done: 'mark_done',
  inbox_dismiss: 'mark_not_mine',
  inbox_snooze: 'snooze',
  inbox_wake: 'bring_back',
  log_work: 'add_worklog',
  handover: 'get_handover',
  rules_list: 'list_rules',
  rules_get: 'get_rule',
  rules_export: 'export_rules',
  rules_history: 'get_rule_history',
  rules_run: 'preview_rules',
  rules_find_status: 'find_status',
  rules_draft: 'draft_rule',
  rules_check: 'check_rule',
  rules_save: 'save_rule',
  rules_delete: 'delete_rules',
  rules_toggle: 'set_rules_enabled',
  rules_reorder: 'reorder_rules',
  rules_import: 'import_rules',
  rules_resort: 'apply_rules',
  tabs_list: 'list_tabs',
  tabs_open: 'open_tabs',
  tabs_close: 'close_tabs',
  tabs_pin: 'pin_tabs',
  skills_list: 'list_skills',
  skills_save: 'save_skill',
  skills_delete: 'delete_skills',
  chats_list: 'list_chats',
  chats_get: 'get_chat',
  chats_delete: 'delete_chats',
  decisions_list: 'list_decisions',
  decisions_add: 'add_decision',
  timers_list: 'list_timers',
  timer_start: 'start_timer',
  timer_stop: 'stop_timer',
  playbooks_list: 'list_playbooks',
  playbook_plan: 'plan_playbook',
  settings_get: 'get_settings',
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
  // What earlier versions saved under other names.
  const old = (value ?? {}) as {
    mcpAllowJql?: unknown;
    mcpDisabledTools?: unknown;
  };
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
        shortcuts[movedCommandId(id) as BindingId] = binding;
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
    openTo: oneOf(MOVED_PAGES[String(v.openTo)] ?? v.openTo, OPEN_TO, d.openTo),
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
    alwaysShowTabs: bool(v.alwaysShowTabs, d.alwaysShowTabs),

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
      [5, 15, 30, 60] as const,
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
    ...accessPreferences(v),
    mcpPort:
      Number.isInteger(v.mcpPort) &&
      (v.mcpPort as number) >= 1024 &&
      (v.mcpPort as number) <= 65535
        ? (v.mcpPort as number)
        : d.mcpPort,
    // Named `mcpAllowJql` and `mcpDisabledTools` before they were every
    // actor's (Nov 2026): a saved one still counts.
    allowJiraSearch: bool(
      v.allowJiraSearch ?? old.mcpAllowJql,
      d.allowJiraSearch,
    ),
    browserSites: Array.isArray(v.browserSites)
      ? [
          ...new Set(
            (v.browserSites as unknown[]).filter(
              (host): host is string => typeof host === 'string' && !!host,
            ),
          ),
        ]
      : d.browserSites,
    disabledTools: Array.isArray(v.disabledTools ?? old.mcpDisabledTools)
      ? [
          ...new Set(
            ((v.disabledTools ?? old.mcpDisabledTools) as unknown[])
              .filter(
                (name): name is string => typeof name === 'string' && !!name,
              )
              // The skills_ tools were recipes_, and old names move to
              // their new ones (`OLD_TOOL_NAMES`).
              .map((name) => {
                const named = name.replace(/^recipes_/, 'skills_');
                return OLD_TOOL_NAMES[named] ?? named;
              }),
          ),
        ]
      : d.disabledTools,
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
  };
}

/**
 * Open to's pages as saved before they moved: the Rules page was Flow, Inbox
 * and the Timesheet were `needs-me` and `week`.
 */
const MOVED_PAGES: Record<string, OpenTo> = {
  flow: 'rules',
  'needs-me': 'inbox',
  week: 'timesheet',
};

/** Where Open to may open (Settings › General): any sidebar page. */
const OPEN_TO: readonly OpenTo[] = [
  'last',
  'inbox',
  'my-work',
  'timesheet',
  'activity',
  'releases',
  'rules',
  'skills',
  'playbooks',
];

/**
 * Settings › Access's preferences, from what's stored now or from what
 * came before it, never giving anything more than it had
 * (docs/settings.md › Access):
 * - The server's level (`mcpMode`) becomes the server On or Off; each
 *   client keeps its own level, lowered to read only (`mcpClientsCap`,
 *   applied by main to the clients' rows) unless the server was Read & write.
 * - The two ask toggles become one, on if either was.
 * - The Assistant's Read or Read & write stays as it was; it is every AI
 *   assistant's level (the MCP clients' too) once main has lowered it to
 *   the lowest any had (`assistantsShareAccess`).
 */
function accessPreferences(
  v: Partial<Record<string, unknown>>,
): Pick<
  Preferences,
  | 'mcpServer'
  | 'mcpClientsCap'
  | 'askBeforeChanges'
  | 'assistantAccess'
  | 'assistantsShareAccess'
> {
  const d = DEFAULT_PREFERENCES;
  const legacyMode = (['off', 'read', 'read-write'] as const).find(
    (mode) => mode === v.mcpMode,
  );
  const legacyAsk = [v.mcpAskBeforeWrite, v.assistantAskBeforeWrite].filter(
    (ask): ask is boolean => typeof ask === 'boolean',
  );
  // Stored now, else what came before it, else the default.
  const serverBefore =
    legacyMode === undefined ? undefined : legacyMode !== 'off';
  const capBefore =
    legacyMode === undefined || legacyMode === 'read-write' ? null : 'read';
  const askBefore = legacyAsk.length ? legacyAsk.some(Boolean) : undefined;
  return {
    mcpServer: bool(v.mcpServer, serverBefore ?? d.mcpServer),
    mcpClientsCap:
      v.mcpClientsCap === 'read' || v.mcpClientsCap === null
        ? v.mcpClientsCap
        : capBefore,
    askBeforeChanges: bool(v.askBeforeChanges, askBefore ?? d.askBeforeChanges),
    assistantAccess: accessLevelOf(v.assistantAccess, d.assistantAccess),
    assistantsShareAccess: bool(
      v.assistantsShareAccess,
      d.assistantsShareAccess,
    ),
  };
}

// ── Registry ──────────────────────────────────────────────────────────────

export type SettingsSectionId =
  | 'general'
  | 'appearance'
  | 'keyboard'
  | 'notifications'
  | 'schedule'
  | 'timesheet'
  | 'jira'
  | 'repositories'
  | 'model'
  | 'access'
  | 'data'
  | 'about'
  /** Opened from About › Licenses; not in the nav. */
  | 'licenses';

/**
 * Sections that are gone, and where their rows went: `settings.open` with an
 * old id (a link saved before) opens the new one.
 */
export const MOVED_SECTIONS: Record<string, SettingsSectionId> = {
  advanced: 'appearance',
  flow: 'general',
  assistant: 'access',
  integrations: 'access',
  plugins: 'access',
};

export interface SettingOption<V = unknown> {
  /** `keys`: the value is an accelerator, drawn for the platform (`acceleratorLabel`). */
  label: string | 'keys';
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
  /** Shows the Licenses page (the open-source packages Relay ships with). */
  | { type: 'licenses' }
  /** The local MCP server: On / Off and its state (store `mcp.status`). */
  | { type: 'mcp-server' }
  /** The version, the latest release and getting it (store `app.update`). */
  | { type: 'update' }
  /**
   * Everything that can act on the data, one row each with the same
   * Off / Read / Read & write: Relay's Assistant, each MCP client (store
   * `mcp.status`; Copy config, Regenerate, Remove in its menu), each plugin
   * (store `plugins.list`), and Add client.
   */
  | { type: 'access-list' }
  /**
   * The tools anything in Access may call (preference `disabledTools`),
   * ticked on or off, folded under "Choose tools…" (store `mcp.status`'s
   * `tools`).
   */
  | { type: 'mcp-tools' }
  /** The attachment cache: on or off, its limit, its size and clearing it. */
  | { type: 'attachment-cache' }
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
  /** Clear data…: a checklist of CLEAR_DATA, then `settings.clearData`. */
  | { type: 'clear-data' }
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
  | 'provider'
  | 'baseUrl'
  | 'model'
  | 'apiKey'
  /** A Built-in model's download. */
  | 'download'
  | 'privacy';

/** Live values the modal reads from the `settingsInfo` query. */
export type SettingDetail = 'dbSize' | 'version' | 'none';

/**
 * When a row shows (`rowShown`): while the custom frame is on, where the
 * window can show glass, on Linux, or for the Assistant's provider in use
 * (`endpoint`: an OpenAI-compatible server; `apiKey`: a provider that takes
 * one, not a local endpoint; `builtin`; `model`: any provider but Off).
 */
export type RowShownWhen =
  | 'customFrame'
  | 'glass'
  | 'linux'
  | 'endpoint'
  | 'apiKey'
  | 'builtin'
  | 'model';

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

export const SETTINGS_NAV: {
  name: string;
  sections: SettingsSectionId[];
}[] = [
  {
    name: 'App',
    sections: ['general', 'appearance', 'keyboard', 'notifications'],
  },
  { name: 'Work', sections: ['schedule', 'timesheet'] },
  {
    name: 'Connections',
    sections: ['jira', 'repositories', 'model', 'access'],
  },
  { name: 'Data', sections: ['data', 'about'] },
];

/** Whether a row shows now (`shownWhen`); `glass` is the window's to say. */
export function rowShown(
  row: Pick<SettingRow, 'shownWhen'>,
  prefs: Pick<Preferences, 'customFrame' | 'assistant'>,
  window: { platform: string; glass: boolean },
): boolean {
  const { provider, baseUrl } = prefs.assistant;
  switch (row.shownWhen) {
    case undefined:
      return true;
    case 'customFrame':
      return prefs.customFrame;
    case 'glass':
      return window.glass;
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
    case 'builtin':
      return provider === 'builtin';
    case 'model':
      return provider !== 'off';
  }
}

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
            id: 'general.openTo',
            label: 'Open to',
            description: 'The screen you see first.',
            control: {
              type: 'select',
              pref: 'openTo',
              options: [
                { label: 'Where you left off', value: 'last' },
                { label: 'Inbox', value: 'inbox' },
                { label: 'My work', value: 'my-work' },
                { label: 'Timesheet', value: 'timesheet' },
                { label: 'Activity', value: 'activity' },
                { label: 'Releases', value: 'releases' },
                { label: 'Rules', value: 'rules' },
                { label: 'Skills', value: 'skills' },
                { label: 'Playbooks', value: 'playbooks' },
              ],
            },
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
            paletteLabel: 'Check for updates',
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
    description: 'Theme, the window’s frame and what the sidebar shows.',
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
            label: 'Side panel tone',
            paletteLabel: 'Theme side panel tone',
            description:
              'The side panel beside the page: a step darker, the same, or a step lighter.',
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
            id: 'appearance.clay',
            label: 'Clay',
            paletteLabel: 'Theme clay',
            description:
              'Soft raised surfaces and sunken fields instead of lines, rounder corners and pills.',
            control: { type: 'toggle', pref: 'clay' },
          },
        ],
      },
      {
        title: 'Window frame',
        rows: [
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
            id: 'appearance.windowFrame',
            label: 'Title bar',
            paletteLabel: 'Window frame on Linux',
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
            shownWhen: 'linux',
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
    id: 'keyboard',
    title: 'Keyboard',
    description:
      'Relay’s shortcut over any app, and every shortcut inside it: click one to record a new one.',
    groups: [
      {
        title: 'Anywhere',
        rows: [
          {
            id: 'keyboard.spotlightShortcut',
            label: 'Search from anywhere',
            paletteLabel: 'Global search shortcut',
            description:
              'Brings Relay to the front with its command menu open, from any app, while Relay runs.',
            control: {
              type: 'segmented',
              pref: 'spotlightShortcut',
              options: [
                { label: 'Off', value: 'off' },
                { label: 'keys', value: 'Alt+Space' },
                { label: 'keys', value: 'Control+Space' },
                { label: 'keys', value: 'Shift+CommandOrControl+Space' },
              ],
            },
          },
        ],
      },
      {
        title: 'In Relay',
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
                { label: 'Only notify rules', value: 'rules' },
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
    ],
  },
  {
    id: 'schedule',
    title: 'Schedule',
    description:
      'Your working time: the Timesheet’s target, the rules’ working day and when you’re away.',
    groups: [
      {
        title: 'Week',
        rows: [
          {
            id: 'schedule.weekStartsOn',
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
            id: 'schedule.timeFormat',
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
        ],
      },
      {
        title: 'Working time',
        rows: [
          {
            id: 'schedule.workingDays',
            label: 'Working days',
            description: 'The days of the week you work.',
            control: { type: 'weekdays', pref: 'workingDays' },
          },
          {
            id: 'schedule.workingHours',
            label: 'Working hours',
            description: 'Gaps outside these hours are never suggested.',
            control: { type: 'time-range', pref: 'workingHours' },
          },
          {
            id: 'schedule.breakMinutes',
            label: 'Break',
            description:
              'Taken within working hours; the rest is a working day, the Timesheet’s target and the rules’ working day.',
            control: {
              type: 'select',
              pref: 'breakMinutes',
              options: [
                { label: 'None', value: 0 },
                { label: formatMinutes(30), value: 30 },
                { label: formatMinutes(45), value: 45 },
                { label: formatMinutes(60), value: 60 },
                { label: formatMinutes(90), value: 90 },
              ],
            },
          },
        ],
      },
      {
        title: 'Days off',
        rows: [
          {
            id: 'schedule.daysOff',
            label: 'Days off',
            description: 'Holidays and leave: not working days.',
            control: { type: 'days-off', pref: 'daysOff' },
          },
          {
            id: 'schedule.calendarFeed',
            label: 'Calendar feed',
            description:
              'Your calendar’s private iCal address (Google: Secret address in iCal format; Outlook: a published calendar’s ICS link). Days it shows you out of office are days off; read hourly and when you Refresh.',
            control: { type: 'calendar-feed' },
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
                { label: formatMinutes(5), value: 5 },
                { label: formatMinutes(10), value: 10 },
                { label: formatMinutes(15), value: 15 },
                { label: formatMinutes(30), value: 30 },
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
    ],
  },
  {
    id: 'jira',
    title: 'Jira',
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
            paletteLabel: 'Sync every (cache interval)',
            label: 'Sync every',
            description:
              'How long Jira data stays cached. Pages, menus and searches ask Jira only for what’s older, and a failed read waits as long; Refresh reads it now. Notifications can come this late.',
            control: {
              type: 'select',
              pref: 'syncEveryMinutes',
              options: [5, 15, 30, 60].map((n) => ({
                label: formatMinutes(n),
                value: n,
              })),
            },
          },
          {
            id: 'jira.syncOnWake',
            label: 'Sync when the computer wakes',
            control: { type: 'toggle', pref: 'syncOnWake' },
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
            id: 'repositories.useCode',
            label: 'Assistant reads their code',
            paletteLabel: 'Assistant: use code from repositories',
            description:
              'Answers and drafts may read branches, commits and files linked to the issue. Off, a new chat starts without its Code chip.',
            control: { type: 'toggle', pref: 'useCode' },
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
          {
            id: 'repositories.branchName',
            label: 'Branch name',
            description:
              'What “Copy branch name” makes from an issue: its title in lower case with dashes.',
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
        ],
      },
    ],
  },
  {
    id: 'model',
    title: 'AI model',
    description:
      'The model Relay’s Assistant runs on. It is optional: everything else works without it.',
    groups: [
      {
        title: 'Model',
        rows: [
          {
            id: 'model.provider',
            label: 'Provider',
            paletteLabel: 'Assistant provider',
            description:
              'Claude or OpenAI (GPT, Codex) with your API key, any server with an OpenAI-compatible API, on this computer or remote, or Built-in. Off turns the Assistant off.',
            control: { type: 'assistant', part: 'provider' },
          },
          {
            id: 'model.baseUrl',
            label: 'Endpoint',
            paletteLabel: 'Model endpoint',
            description:
              'The server’s OpenAI-compatible base URL, usually ending in /v1.',
            control: { type: 'assistant', part: 'baseUrl' },
            shownWhen: 'endpoint',
          },
          {
            id: 'model.apiKey',
            label: 'API key',
            paletteLabel: 'Model API key',
            control: { type: 'assistant', part: 'apiKey' },
            shownWhen: 'apiKey',
          },
          {
            id: 'model.model',
            label: 'Model',
            paletteLabel: 'Model name',
            control: { type: 'assistant', part: 'model' },
            shownWhen: 'model',
          },
          {
            id: 'model.download',
            label: 'Download',
            paletteLabel: 'Built-in model download',
            control: { type: 'assistant', part: 'download' },
            shownWhen: 'builtin',
          },
          {
            id: 'model.builtinKeepLoaded',
            label: 'Keep loaded',
            paletteLabel: 'Keep built-in model loaded',
            description:
              'After an answer, the model stays in memory this long so the next answer starts at once; it unloads when it’s idle longer. About 5 GB while loaded.',
            control: {
              type: 'select',
              pref: 'builtinKeepLoadedMinutes',
              options: [
                { label: 'Unload after each answer', value: 0 },
                { label: formatMinutes(2), value: 2 },
                { label: formatMinutes(5), value: 5 },
                { label: formatMinutes(10), value: 10 },
                { label: formatMinutes(30), value: 30 },
                { label: formatMinutes(60), value: 60 },
              ],
            },
            shownWhen: 'builtin',
          },
          {
            id: 'model.privacy',
            label: 'What leaves this computer',
            control: { type: 'assistant', part: 'privacy' },
          },
        ],
      },
    ],
  },
  {
    id: 'access',
    title: 'Access',
    description:
      'Everything that can read or change your data through Relay: its Assistant, apps using its MCP server, and plugins.',
    groups: [
      {
        title: 'Local MCP server',
        rows: [
          {
            id: 'access.mcpServer',
            label: 'Local MCP server',
            paletteLabel: 'MCP server',
            description:
              'Lets AI apps on this computer (Claude Code, Claude Desktop, Codex and ChatGPT, Cursor) use Relay, each as far as its row below allows.',
            control: { type: 'mcp-server' },
          },
          {
            id: 'access.mcpPort',
            label: 'Port',
            paletteLabel: 'MCP port',
            description: 'Local only (127.0.0.1).',
            control: { type: 'number', pref: 'mcpPort', min: 1024, max: 65535 },
          },
        ],
      },
      {
        title: 'Who can act on your data',
        rows: [
          {
            id: 'access.list',
            label: 'Access',
            paletteLabel: 'Access: AI assistants and MCP clients',
            description:
              'Off: it can’t use Relay. Read: it reads, and makes drafts and proposals that wait for you. Read & write: it may also change issues, Inbox, rules and pages. ChatGPT’s chats can’t reach a server on this computer; its desktop app uses Relay through Codex.',
            control: { type: 'access-list' },
          },
          {
            id: 'access.askBeforeChanges',
            label: 'Ask before changes',
            description:
              'Changes to Jira, rules and skills, and actions on web pages wait for your OK in the review dialog, from the Assistant and every app alike. Drafts never ask: they wait for you anyway.',
            control: { type: 'toggle', pref: 'askBeforeChanges' },
          },
          {
            id: 'access.allowJql',
            label: 'Allow Jira searches',
            paletteLabel: 'Access: allow Jira searches',
            description:
              'Lets them run JQL on Jira with your account, beyond the issues stored here.',
            control: { type: 'toggle', pref: 'allowJiraSearch' },
          },
          {
            id: 'access.tools',
            label: 'Tools',
            paletteLabel: 'MCP tools',
            description:
              'What they may call, the Assistant included. A tool ticked off is offered to none of them.',
            control: { type: 'mcp-tools' },
          },
        ],
      },
      {
        title: 'Open in',
        rows: [
          {
            id: 'access.agentDefault',
            label: 'Default app',
            paletteLabel: 'Open in: default app',
            description:
              'Where Open in…’s shortcut and the issue header’s button start a chat.',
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
            id: 'access.claudeCodeIn',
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
              label: 'reveal',
              command: 'settings.showDatabase',
              detail: 'dbSize',
            },
          },
          {
            id: 'data.keepDays',
            label: 'Keep history for',
            description:
              'Done issues, activity, rule runs and unviewed images. Inbox items stay until you clear them.',
            control: {
              type: 'select',
              pref: 'keepDays',
              options: [7, 14, 30, 90].map((n) => ({
                label: formatDays(n),
                value: n,
              })),
            },
          },
          {
            id: 'data.attachmentCache',
            label: 'Attachment cache',
            paletteLabel: 'Attachment cache',
            description:
              'Keeps images and videos you view for offline viewing, up to the limit; the least recently viewed go first. Other files open in Jira.',
            control: { type: 'attachment-cache' },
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
            id: 'about.logs',
            label: 'Logs',
            description: 'For bug reports.',
            control: {
              type: 'button',
              label: 'reveal',
              command: 'settings.showLogs',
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

/**
 * Row ids that moved, by their old id: `settings.open { row }` with an old
 * one (a link saved before) lights the row where it went.
 */
export const MOVED_ROWS: Record<string, string> = {
  'general.spotlightShortcut': 'keyboard.spotlightShortcut',
  'general.weekStartsOn': 'schedule.weekStartsOn',
  'general.timeFormat': 'schedule.timeFormat',
  'general.workingHours': 'schedule.workingHours',
  'general.breakMinutes': 'schedule.breakMinutes',
  'general.workingDays': 'schedule.workingDays',
  'general.daysOff': 'schedule.daysOff',
  'general.calendarFeed': 'schedule.calendarFeed',
  'general.calendarFeedStatus': 'schedule.calendarFeed',
  'advanced.windowFrame': 'appearance.windowFrame',
  'jira.keepDays': 'data.keepDays',
  'assistant.useCode': 'repositories.useCode',
  'assistant.access': 'access.list',
  'assistant.askBeforeWrite': 'access.askBeforeChanges',
  'integrations.mcpMode': 'access.mcpServer',
  'integrations.mcpStatus': 'access.mcpServer',
  'integrations.mcpAskBeforeWrite': 'access.askBeforeChanges',
  'integrations.mcpAllowJql': 'access.allowJql',
  'integrations.mcpPort': 'access.mcpPort',
  'integrations.mcpClients': 'access.list',
  'integrations.mcpTools': 'access.tools',
  'integrations.agentDefault': 'access.agentDefault',
  'integrations.claudeCodeIn': 'access.claudeCodeIn',
  'plugins.list': 'access.list',
  'model.status': 'model.provider',
  'data.cacheAttachments': 'data.attachmentCache',
  'data.attachmentsMaxMB': 'data.attachmentCache',
};

export const settingsSection = (id: SettingsSectionId) =>
  SETTINGS.find((section) => section.id === id) as SettingsSection;

/** A row's id now, for one that moved (`MOVED_ROWS`). */
export const currentRowId = (rowId: string) => MOVED_ROWS[rowId] ?? rowId;

/** A section's id now, for one that went (`MOVED_SECTIONS`); else none. */
export function currentSectionId(
  id: string | undefined,
): SettingsSectionId | undefined {
  if (!id) return undefined;
  if (SETTINGS.some((section) => section.id === id))
    return id as SettingsSectionId;
  return MOVED_SECTIONS[id];
}

/** The section holding a row (`settings.open`'s target), moved ones too. */
export function sectionOfRow(rowId: string | undefined) {
  if (!rowId) return undefined;
  const id = currentRowId(rowId);
  return SETTINGS.find((section) =>
    section.groups.some((group) => group.rows.some((r) => r.id === id)),
  )?.id;
}

/**
 * Rows matching a search, grouped by section, with each row's group title;
 * with `shown`, only the rows it shows now (`rowShown`).
 */
export function searchSettings(
  query: string,
  shown: (row: SettingRow) => boolean = () => true,
) {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  return SETTINGS.flatMap((section) => {
    const rows = section.groups.flatMap((group) =>
      group.rows
        .filter(shown)
        .filter((row) =>
          [
            row.label,
            row.paletteLabel,
            row.description,
            group.title,
            section.title,
          ].some((t) => (t ?? '').toLowerCase().includes(q)),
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
