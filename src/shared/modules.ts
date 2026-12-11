// Feature modules (docs/modules.md): what Relay shows beyond its core, each
// turned on or off as a whole. The core (Inbox, My work, the Timesheet and
// timers, Search, epics and projects) is always there; a fresh install also
// turns on what most use every day (`MODULES_ON_AT_FIRST`), and the rest
// waits in Settings › Features.
//
// A module owns command ids (by prefix or one by one), pages and Settings
// sections; its MCP tool families are tagged where the toolset is made
// (main/mcp/tools/index.ts). While it's off, no
// sidebar row, Settings section, ⌘K row, menu item or shortcut offers them,
// and an AI app keeps only its read tools. What runs on its own (the rules
// engine on its default rules, a plugin already on) keeps running: a module
// is what the user is shown, never what Relay does with their data.

import type { CommandId } from './commands';

export type ModuleId =
  | 'triage'
  | 'releases'
  | 'standup'
  | 'rules'
  | 'playbooks'
  | 'assistant'
  | 'aiApps'
  | 'plugins'
  | 'activity';

/** Which modules are on, each by id. */
export type ModulesOn = Record<ModuleId, boolean>;

export interface ModuleDefinition {
  id: ModuleId;
  /** Its name in Settings › Features and in "Turn on …". */
  title: string;
  /** One line on what it's for, for someone who never used it. */
  description: string;
  /** Other words ⌘K finds its Turn on and Turn off rows by. */
  keywords: string;
  /** Its commands: every id that starts with one of these… */
  prefixes?: readonly string[];
  /** …and these, one by one. */
  commands?: readonly CommandId[];
  /** `automation.*`'s kind it owns (the Rules, Playbooks or Skills view). */
  automationKind?: 'rule' | 'playbook' | 'skill';
  /** Its fixed pages (`rules`), and page ids that start with one (`release:`). */
  pages?: readonly string[];
  pagePrefixes?: readonly string[];
  /** Its Settings sections and pages in Settings (`SettingsNavId`). */
  settings?: readonly string[];
}

/** Every module, in the order Settings › Features lists them. */
export const MODULES: readonly ModuleDefinition[] = [
  {
    id: 'triage',
    title: 'Triage',
    description:
      'A page of new issues waiting for an owner, with suggested epics, assignees and look-alikes.',
    keywords: 'new issues owner assign suggestions',
    prefixes: ['triage.'],
    commands: ['nav.triage'],
    pages: ['triage'],
  },
  {
    id: 'releases',
    title: 'Releases',
    description:
      'A page for each release across your projects: its issues, what’s left and its release notes.',
    keywords: 'release notes fix version',
    prefixes: ['releases.'],
    commands: ['nav.releases'],
    pages: ['releases'],
    pagePrefixes: ['release:'],
  },
  {
    id: 'standup',
    title: 'Standup and handover',
    description:
      'What you did yesterday and plan today, and a handover before time off, ready to copy.',
    keywords: 'daily yesterday today time off',
    prefixes: ['standup.', 'handover.'],
    pages: ['standup'],
  },
  {
    id: 'rules',
    title: 'Rules',
    description:
      'Choose what reaches Inbox and what notifies you. While off, Inbox keeps using the default rules.',
    keywords: 'inbox notifications notify filter automation',
    prefixes: ['rules.'],
    commands: ['nav.rules'],
    automationKind: 'rule',
    pages: ['rules'],
    settings: ['rules'],
  },
  {
    id: 'playbooks',
    title: 'Playbooks',
    description:
      'Steps run on an issue in one go: move it, assign it, start a timer, comment.',
    keywords: 'automation steps workflow',
    prefixes: ['playbooks.'],
    commands: ['nav.playbooks'],
    automationKind: 'playbook',
    pages: ['playbooks'],
    settings: ['playbooks'],
  },
  {
    id: 'assistant',
    title: 'Assistant',
    description:
      'An AI model that drafts answers, comments and fields from an issue and its code, and opens an issue in AI apps.',
    keywords: 'ai model chat claude gpt skills draft open in',
    prefixes: ['assistant.', 'skills.', 'agents.', 'quickActions.'],
    commands: [
      'nav.assistant',
      'nav.skills',
      'issues.askAssistant',
      'issues.generateField',
      'issues.runSkill',
      'issues.showSuggestion',
      'issues.openInAgent',
    ],
    automationKind: 'skill',
    pages: ['assistant', 'skills'],
    settings: ['model', 'skills'],
  },
  {
    id: 'aiApps',
    title: 'AI apps',
    description:
      'Let AI apps on this computer, such as Claude, read and change your Jira data through Relay, and act in your browser.',
    keywords: 'mcp claude codex chatgpt browser access',
    prefixes: ['mcp.', 'browser.', 'captures.'],
    commands: ['nav.captures'],
    pages: ['captures'],
    settings: ['access', 'sites', 'captures'],
  },
  {
    id: 'plugins',
    title: 'Plugins',
    description:
      'Add commands and buttons from plugins, such as Invoice for invoices and work reports.',
    keywords: 'invoice work report extensions',
    prefixes: ['plugins.'],
    settings: ['plugins'],
  },
  {
    // The page only: `activity.*` also feeds Standup and timesheet drafts.
    id: 'activity',
    title: 'Activity',
    description:
      'A bird’s-eye view of what you did: commits, branches and Jira changes on a calendar, to check what Relay sees.',
    keywords: 'heatmap commits git signals debug diagnostics',
    commands: ['nav.activity'],
    pages: ['activity'],
    settings: ['activity'],
  },
];

export const MODULE_IDS = MODULES.map((one) => one.id);

/** A module's name, as Settings › Features and ⌘K say it. */
export const moduleTitle = (id: ModuleId) =>
  MODULES.find((one) => one.id === id)?.title ?? id;

/**
 * What a fresh install turns on besides the core: what most people use
 * every day. Playbooks, Plugins (with Invoice) and Activity wait in
 * Settings › Features and ⌘K's Turn on rows.
 */
export const MODULES_ON_AT_FIRST: readonly ModuleId[] = [
  'triage',
  'releases',
  'standup',
  'rules',
  'assistant',
  'aiApps',
];

/** A fresh install's: the core and `MODULES_ON_AT_FIRST`. */
export const MODULES_NEW: ModulesOn = Object.fromEntries(
  MODULE_IDS.map((id) => [id, MODULES_ON_AT_FIRST.includes(id)]),
) as ModulesOn;

/** The core alone: every module off. */
export const MODULES_CORE: ModulesOn = Object.fromEntries(
  MODULE_IDS.map((id) => [id, false]),
) as ModulesOn;

/** Everything on: an install from before modules, and the demo. */
export const MODULES_ALL: ModulesOn = Object.fromEntries(
  MODULE_IDS.map((id) => [id, true]),
) as ModulesOn;

/**
 * What an install that never chose starts with: an install from before
 * modules (`before`: it stored preferences or a place) keeps everything it
 * showed, as does the demo; a fresh one starts with `MODULES_NEW`.
 */
export const modulesAtFirstOpen = (facts: {
  before: boolean;
  demo: boolean;
}): ModulesOn => (facts.before || facts.demo ? MODULES_ALL : MODULES_NEW);

/** A stored value as modules: each known one a boolean, else `fallback`'s. */
export function readModules(value: unknown, fallback: ModulesOn): ModulesOn {
  const stored =
    value && typeof value === 'object'
      ? (value as Record<string, unknown>)
      : {};
  return Object.fromEntries(
    MODULE_IDS.map((id) => [
      id,
      typeof stored[id] === 'boolean' ? stored[id] : fallback[id],
    ]),
  ) as ModulesOn;
}

/** The module a command belongs to, null for the core's. */
export function moduleOfCommand(
  id: CommandId,
  params?: unknown,
): ModuleId | null {
  if (id.startsWith('automation.')) {
    const kind = (params as { kind?: unknown } | undefined)?.kind;
    return MODULES.find((one) => one.automationKind === kind)?.id ?? null;
  }
  // My work's Standup view.
  if (
    id === 'myWork.setView' &&
    (params as { view?: unknown } | undefined)?.view === 'standup'
  )
    return 'standup';
  const found = MODULES.find(
    (one) =>
      one.commands?.includes(id) ||
      one.prefixes?.some((prefix) => id.startsWith(prefix)),
  );
  return found?.id ?? null;
}

/** The module a page belongs to (`release:#4.2` Releases'), null for the core's. */
export function moduleOfPage(page: string): ModuleId | null {
  const found = MODULES.find(
    (one) =>
      one.pages?.includes(page) ||
      one.pagePrefixes?.some((prefix) => page.startsWith(prefix)),
  );
  return found?.id ?? null;
}

/** The module a Settings section or page in Settings belongs to. */
export function moduleOfSettings(id: string): ModuleId | null {
  return MODULES.find((one) => one.settings?.includes(id))?.id ?? null;
}

/**
 * Whether something of `module` shows: the core's always does; with no
 * modules known (a store from before them), everything does.
 */
export const moduleOn = (
  modules: ModulesOn | undefined,
  module: ModuleId | null,
) => module === null || (modules?.[module] ?? true);

/**
 * Whether a command is offered while these modules are on: its module's
 * on, and Turn on / Turn off only for a module they'd change.
 */
export function commandOn(
  modules: ModulesOn | undefined,
  id: CommandId,
  params?: unknown,
): boolean {
  if (id === 'modules.enable' || id === 'modules.disable') {
    const module = (params as { module?: ModuleId } | undefined)?.module;
    if (!module || !modules) return true;
    return modules[module] === (id === 'modules.disable');
  }
  return moduleOn(modules, moduleOfCommand(id, params));
}

/** Whether a page shows while these modules are on. */
export const pageOn = (modules: ModulesOn | undefined, page: string) =>
  moduleOn(modules, moduleOfPage(page));

/** Whether a Settings section or page shows while these modules are on. */
export const settingsOn = (modules: ModulesOn | undefined, id: string) =>
  moduleOn(modules, moduleOfSettings(id));
