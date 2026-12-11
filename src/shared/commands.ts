// The command catalog: every action the app can perform, by name.
//
// Anything can run a command: a click, a shortcut, a menu item, the tray, an
// MCP tool, another command. Triggers only know the id; the handler lives in
// one feature module. See docs/commands.md.

import type { TriageKind } from './triage/suggest';
import type { z } from 'zod';
import type { Effect, LeftOut } from './access';
import {
  parseInput,
  type CommandHost,
  type Palette,
  type PaletteRow,
  type SpecsOf,
} from './operations';
import { TIMER_COMMANDS } from './features/timers/operations';
import { ACTIVITY_COMMANDS } from './features/activity/operations';
import { BROWSER_COMMANDS } from './features/browser/operations';
import { INBOX_COMMANDS } from './features/inbox/operations';
import { ISSUE_COMMANDS } from './features/issues/operations';
import { ISSUE_READ_COMMANDS } from './features/issues/reads';
import { PLAYBOOK_COMMANDS } from './features/playbooks/operations';
import { RULE_COMMANDS } from './features/rules/operations';
import { TAB_COMMANDS } from './features/tabs/operations';
import { ACCESS_COMMANDS } from './features/access/operations';
import { ACCOUNT_COMMANDS } from './features/accounts/operations';
import { AGENT_COMMANDS } from './features/agents/operations';
import { APP_COMMANDS } from './features/app/operations';
import { ASSISTANT_COMMANDS } from './features/assistant/operations';
import { ATTACHMENT_COMMANDS } from './features/attachments/operations';
import { AUTOMATION_COMMANDS } from './features/automation/operations';
import { CALENDAR_COMMANDS } from './features/calendar/operations';
import { COMMENT_COMMANDS } from './features/comments/operations';
import { DECISION_COMMANDS } from './features/decisions/operations';
import { EPIC_COMMANDS } from './features/epics/operations';
import { ERROR_COMMANDS } from './features/errors/operations';
import { HANDOVER_COMMANDS } from './features/handover/operations';
import { ISSUE_ASSISTANT_COMMANDS } from './features/issues/assistant';
import { ISSUE_EDIT_COMMANDS } from './features/issues/edits';
import { ISSUE_NAVIGATION_COMMANDS } from './features/issues/navigation';
import { ISSUE_VIEW_COMMANDS } from './features/issues/views';
import { JIRA_COMMANDS } from './features/jira/operations';
import { MODULE_COMMANDS } from './features/modules/operations';
import { TOOLBAR_COMMANDS } from './features/toolbars/operations';
import { NAVIGATION_COMMANDS } from './features/navigation/operations';
import { RELEASE_COMMANDS } from './features/releases/operations';
import { REVIEW_COMMANDS } from './features/review/operations';
import { SEARCH_COMMANDS } from './features/search/operations';
import { SETTINGS_COMMANDS } from './features/settings/operations';
import { SKILL_COMMANDS } from './features/skills/operations';
import { OUTBOX_COMMANDS } from './features/sync/operations';
import { SYNC_COMMANDS } from './features/sync/operations';
import { PROJECT_COMMANDS } from './features/projects/operations';
import { TRIAGE_COMMANDS } from './features/triage/operations';
import { WORKLOG_COMMANDS } from './features/worklogs/operations';

export {
  PALETTE_SECTIONS,
  type CommandHost,
  type PaletteSection,
  type SelectionKind,
} from './operations';
import type { Rule } from './rules/model';
import type { PreferenceKey, Preferences } from './settings';

interface Spec<P = void, R = void> {
  params: P;
  result: R;
}

/**
 * A field menu's target: one issue, or (`keys`, several) the selection it
 * belongs to, whose menu then changes all of them (`PaletteSpec.many`).
 */
export interface SelectionField {
  key: string;
  keys?: string[];
}

/** What Accept made: each issue's changes, and what couldn't be. */
export interface TriageAccepted {
  accepted: { key: string; kind: TriageKind; value: string; label: string }[];
  refused: { key: string; error: string }[];
}

/** One rule of an import file, against the current list. */
export interface RulesImportEntry {
  rule: Rule;
  state: 'new' | 'replaces' | 'unchanged';
  /** Statuses this Jira site doesn't have (the rule would arrive turned off). */
  unknownStatuses: string[];
}

export interface RulesImportPreview {
  fileName: string;
  entries: RulesImportEntry[];
}

/**
 * The catalog: every feature's command definitions (`src/shared/features/*`),
 * parsed at every door. A main command that writes one issue returns a
 * `BatchOutcome` too (its key in `changed`, or `unchanged`), as the batches
 * do; a write the app can't make throws, recorded on the Errors page.
 */
const DEFINED_COMMANDS = {
  ...ACCESS_COMMANDS,
  ...ACCOUNT_COMMANDS,
  ...AGENT_COMMANDS,
  ...APP_COMMANDS,
  ...ASSISTANT_COMMANDS,
  ...ATTACHMENT_COMMANDS,
  ...AUTOMATION_COMMANDS,
  ...CALENDAR_COMMANDS,
  ...COMMENT_COMMANDS,
  ...DECISION_COMMANDS,
  ...EPIC_COMMANDS,
  ...ERROR_COMMANDS,
  ...HANDOVER_COMMANDS,
  ...ISSUE_ASSISTANT_COMMANDS,
  ...ISSUE_EDIT_COMMANDS,
  ...ISSUE_NAVIGATION_COMMANDS,
  ...ISSUE_VIEW_COMMANDS,
  ...JIRA_COMMANDS,
  ...MODULE_COMMANDS,
  ...TOOLBAR_COMMANDS,
  ...NAVIGATION_COMMANDS,
  ...RELEASE_COMMANDS,
  ...REVIEW_COMMANDS,
  ...SEARCH_COMMANDS,
  ...SETTINGS_COMMANDS,
  ...SKILL_COMMANDS,
  ...OUTBOX_COMMANDS,
  ...PROJECT_COMMANDS,
  ...SYNC_COMMANDS,
  ...TRIAGE_COMMANDS,
  ...WORKLOG_COMMANDS,
  ...TIMER_COMMANDS,
  ...ACTIVITY_COMMANDS,
  ...BROWSER_COMMANDS,
  ...INBOX_COMMANDS,
  ...ISSUE_COMMANDS,
  ...ISSUE_READ_COMMANDS,
  ...PLAYBOOK_COMMANDS,
  ...RULE_COMMANDS,
  ...TAB_COMMANDS,
};

/**
 * The one command whose type is written here: a preference's value names
 * the catalog (`shortcuts`, by command id), so its type can't be inferred
 * from a definition the catalog's own type is made of. Its schema is
 * defined like the rest (settings' feature).
 */
interface SelfNamingCommands {
  /** Changes one preference; main normalises and applies it. */
  'settings.set': Spec<{
    key: PreferenceKey;
    value: Preferences[PreferenceKey];
  }>;
}

export type CommandMap = Omit<
  SpecsOf<typeof DEFINED_COMMANDS>,
  keyof SelfNamingCommands
> &
  SelfNamingCommands;
export type CommandId = keyof CommandMap;
export type CommandParams<K extends CommandId> = CommandMap[K]['params'];
export type CommandResult<K extends CommandId> = CommandMap[K]['result'];

/** The commands that run with no params: a menu row or a button runs one by id alone. */
export type PlainCommandId = {
  [K in CommandId]: undefined extends CommandParams<K> ? K : never;
}[CommandId];

/** A command with its params, paired, so a call kept to run later is checked where it's made. */
export type CommandCall =
  | { [K in CommandId]: { id: K; params: CommandParams<K> } }[CommandId]
  | { id: PlainCommandId; params?: undefined };

/**
 * A command to run once another is done (the Move dialog's `then`). An
 * interface, so a command's own params may hold one.
 */
export interface FollowUp {
  call: CommandCall;
}

export interface CommandSpec<K extends CommandId = CommandId> {
  host: CommandHost;
  /** Menu label and command palette title. */
  title: string;
  /** How the command palette offers it; without it, the palette never does. */
  palette?: PaletteSpec<K>;
  /** What it takes: parsed at every door. */
  input: z.ZodType;
  /** What it does for a caller outside Relay's windows (`CommandDefinition`). */
  effect?: Effect;
  leftOut?: LeftOut;
  jiraSearch?: true;
  /** Its default binding (`KEYMAP`). */
  keys?: string;
}

/** The Automation page's kinds: its views' lists. */
export type AutomationKind = 'rule' | 'skill' | 'playbook';

/** An Automation list command's target: its kind, else the shown view's. */
export type AutomationTarget = { kind?: AutomationKind } | undefined;

/**
 * A command's place in the command palette (`Palette`), its rows' params
 * the command's own.
 */
export type PaletteSpec<K extends CommandId> = Palette<CommandParams<K>> & {
  keysOf?: CommandId;
};

/** One of a command's rows (`PaletteRow`). */
export type PaletteEntry<K extends CommandId> = PaletteRow<CommandParams<K>>;

export const COMMANDS = DEFINED_COMMANDS as unknown as {
  [K in CommandId]: CommandSpec<K>;
};

export function isCommandId(value: unknown): value is CommandId {
  return typeof value === 'string' && Object.hasOwn(COMMANDS, value);
}

/**
 * Params from outside typed code, as the command's: from IPC, a plugin, a
 * stored MCP request, or a palette row built from the catalog by id. Parsed
 * with its schema (`parseInput`), throwing what was wrong.
 */
export function paramsOfCommand<K extends CommandId>(
  id: K,
  params: unknown,
): CommandParams<K> {
  return parseInput(id, COMMANDS[id].input, params) as CommandParams<K>;
}

/** Settings › Model's own: they set the Assistant up, so they always show. */
const ASSISTANT_SETUP = new Set<CommandId>([
  // ⌘J without a model opens Settings › Model to set one up.
  'assistant.open',
  'assistant.testConnection',
  'assistant.setApiKey',
  'assistant.pickRepositoryFolder',
  'assistant.addRepository',
  'assistant.removeRepository',
  'assistant.updateRepository',
  'assistant.repositoryStatus',
]);

/** Ways in to the Assistant and skills that aren't named `assistant.*`. */
const ASSISTANT_ENTRIES = new Set<CommandId>([
  'nav.assistant',
  'nav.skills',
  'issues.askAssistant',
  'issues.generateField',
  'issues.runSkill',
  'issues.showSuggestion',
]);

/**
 * The Assistant's and skills' commands: until a model is set up
 * (`assistantSetUp`) no palette, menu, shortcut or click offers or runs
 * them, except Settings › Model's own (docs/assistant.md).
 */
export function needsAssistant(id: CommandId): boolean {
  if (ASSISTANT_SETUP.has(id)) return false;
  return (
    id.startsWith('assistant.') ||
    id.startsWith('skills.') ||
    ASSISTANT_ENTRIES.has(id)
  );
}
