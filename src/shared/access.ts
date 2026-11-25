// What may touch the user's data (docs/security.md › Access): one table for
// everything outside Relay's own windows that acts on it — Relay's
// Assistant, each MCP client and each plugin. Each has one level, Off /
// Read / Read & write (Settings › Access); what a level allows is decided
// here, by the effect of each query, mutation, command and MCP tool, and
// MCP, the Assistant and plugins all check against it.

import type { CommandId } from './commands';
import type { MutationName } from './data/mutations';
import type { QueryName } from './data/queries';
import { currentToolName } from './mcp';

/** One row of Settings › Access: what it may do. */
export type AccessLevel = 'off' | 'read' | 'read-write';

export const ACCESS_LEVELS: readonly AccessLevel[] = [
  'off',
  'read',
  'read-write',
];

/**
 * What a call does, which decides the level it needs and whether it waits
 * for the user's OK while "Ask before changes" is on:
 * - `read`: reads only.
 * - `draft`: makes something that stays in Relay until the user keeps it —
 *   issue and timesheet drafts, a proposed change set or rule. It waits in
 *   Relay already, so it never asks.
 * - `local`: changes Relay's own state, never Jira: Inbox marks, tabs,
 *   timers, decision records. Runs at once (undo-free, as every outside
 *   write).
 * - `setup`: changes what decides later or keeps the user's records: rules,
 *   skills, chats. Asks first.
 * - `jira`: changes Jira through the outbox. Asks first.
 * - `external`: acts outside Relay, for real (a web page's own tool). Asks
 *   first.
 */
export type Effect = 'read' | 'draft' | 'local' | 'setup' | 'jira' | 'external';

/** The level each effect needs. */
export const EFFECT_LEVEL: Record<Effect, Exclude<AccessLevel, 'off'>> = {
  read: 'read',
  draft: 'read',
  local: 'read-write',
  setup: 'read-write',
  jira: 'read-write',
  external: 'read-write',
};

/** Whether an effect waits for the user's OK while "Ask before changes" is on. */
export const EFFECT_ASKS: Record<Effect, boolean> = {
  read: false,
  draft: false,
  local: false,
  setup: true,
  jira: true,
  external: true,
};

const rank = (level: AccessLevel) => ACCESS_LEVELS.indexOf(level);

/** Whether `level` allows a call with this effect. */
export const allows = (level: AccessLevel, effect: Effect) =>
  level !== 'off' && rank(level) >= rank(EFFECT_LEVEL[effect]);

/** The lower of two levels: a client never gets more than either allows. */
export const lowerLevel = (a: AccessLevel, b: AccessLevel): AccessLevel =>
  rank(a) <= rank(b) ? a : b;

/** Whether `after` gives more than `before`. */
export const widens = (before: AccessLevel, after: AccessLevel) =>
  rank(after) > rank(before);

/** A stored level, else `fallback`. */
export const accessLevelOf = (
  value: unknown,
  fallback: AccessLevel,
): AccessLevel =>
  ACCESS_LEVELS.includes(value as AccessLevel)
    ? (value as AccessLevel)
    : fallback;

// ── Queries and mutations: what a plugin may call directly ────────────────

/**
 * Queries a caller outside Relay's windows may run directly (a plugin's
 * `relay.query`), with `read` or more; null: only Relay's own windows,
 * never another client's business or the user's setup. Every name is
 * decided here before it type-checks.
 */
export const QUERY_ACCESS: { [Q in QueryName]: 'read' | null } = {
  issueList: 'read',
  worklogs: 'read',
  worklog: 'read',
  inbox: 'read',
  activity: 'read',
  workedOn: 'read',
  issueTimes: 'read',
  standup: 'read',
  standupIssues: 'read',
  searchIssues: 'read',
  findIssues: 'read',
  searchComments: 'read',
  searchDecisions: 'read',
  comments: 'read',
  projectStatuses: 'read',
  notifications: 'read',
  issueActivity: 'read',
  issueDetails: 'read',
  issueFields: 'read',
  epicPage: 'read',
  statusHistory: 'read',
  projectPage: 'read',
  issueRichFields: 'read',
  richTextFields: 'read',
  person: 'read',
  people: 'read',
  issueMentions: 'read',
  decisions: 'read',
  releaseReadiness: 'read',
  releasePage: 'read',
  releases: 'read',
  releaseLanes: 'read',
  releaseRoadmap: 'read',
  // The Assistant's drafts and suggestions: the model's, not Jira's.
  worklogDrafts: null,
  worklogDraft: null,
  worklogDraftsStatus: null,
  triageSuggestions: null,
  handover: null,
  issueFieldAssistant: null,
  // The user's own setup and other clients' business.
  rules: null,
  ruleRuns: null,
  skills: null,
  settingsInfo: null,
  conversations: null,
  conversation: null,
  errors: null,
  captures: null,
  changeSets: null,
  mcpRequests: null,
};

/** A mutation no caller outside Relay's windows runs directly, and what it does. */
export interface WindowOnly {
  effect: Effect;
  windowOnly: true;
}

const windowOnly = (effect: Effect): WindowOnly => ({
  effect,
  windowOnly: true,
});

/**
 * Every mutation's effect. A caller outside Relay's windows (a plugin's
 * `relay.mutate`) may run one directly by that effect; `windowOnly`: never
 * directly, only from Relay's own windows or through an MCP tool that
 * decides it (approvals, applying a change set, Inbox, rules, skills,
 * drafts to publish or accept, deletes). Every name is decided here before
 * it type-checks.
 */
export const MUTATION_ACCESS: {
  [M in MutationName]: Effect | WindowOnly;
} = {
  issueLinkAdd: 'jira',
  issueLinkRemove: 'jira',
  issueRelationAdd: 'jira',
  issueRelationRemove: 'jira',
  issueCommentAdd: 'jira',
  issueCommentEdit: 'jira',
  issueCreate: 'jira',
  issueTransition: 'jira',
  issueAssign: 'jira',
  issueSetField: 'jira',
  worklogAdd: 'jira',
  worklogEdit: 'jira',
  worklogMove: 'jira',
  timerStart: 'local',
  timerStop: 'local',
  timerAdjust: 'local',
  timerAdd: 'local',
  decisionAdd: 'local',
  decisionEdit: 'local',
  releaseNoteEdit: 'local',
  // Deleting the user's Jira data, or files (bytes don't cross the bridge).
  issueCommentDelete: windowOnly('jira'),
  worklogDelete: windowOnly('jira'),
  issueAttachmentAdd: windowOnly('jira'),
  issueAttachmentHold: windowOnly('jira'),
  issueAttachmentRemove: windowOnly('jira'),
  // Drafts the user publishes or accepts themselves.
  issueDraftPublish: windowOnly('jira'),
  issueDraftDiscard: windowOnly('draft'),
  worklogDraftsGenerate: windowOnly('draft'),
  worklogDraftsAccept: windowOnly('jira'),
  worklogDraftsDiscard: windowOnly('draft'),
  worklogDraftsMove: windowOnly('draft'),
  worklogDraftsPin: windowOnly('draft'),
  worklogDraftsAdd: windowOnly('draft'),
  // Approvals and applying what another client proposed.
  mcpRequestApprove: windowOnly('jira'),
  mcpRequestDeny: windowOnly('local'),
  changeSetApply: windowOnly('jira'),
  changeSetDismiss: windowOnly('local'),
  // What reaches Inbox, and the user's reading of it.
  inboxMarkRead: windowOnly('local'),
  inboxMarkUnread: windowOnly('local'),
  inboxMarkAll: windowOnly('local'),
  inboxClear: windowOnly('local'),
  inboxClearAll: windowOnly('local'),
  inboxSnooze: windowOnly('local'),
  inboxWake: windowOnly('local'),
  issueMarkSeen: windowOnly('local'),
  ruleCreate: windowOnly('setup'),
  ruleSave: windowOnly('setup'),
  ruleDelete: windowOnly('setup'),
  ruleToggle: windowOnly('setup'),
  ruleReorder: windowOnly('setup'),
  ruleDuplicate: windowOnly('setup'),
  ruleReset: windowOnly('setup'),
  rulesImport: windowOnly('setup'),
  ruleReplaceStatus: windowOnly('setup'),
  rulesResort: windowOnly('setup'),
  triageDismiss: windowOnly('local'),
  // The app's own records: skills, playbooks, chats, captures, errors.
  skillCreate: windowOnly('setup'),
  skillSave: windowOnly('setup'),
  skillDelete: windowOnly('setup'),
  skillDuplicate: windowOnly('setup'),
  skillReorder: windowOnly('setup'),
  skillRestoreDefaults: windowOnly('setup'),
  skillStartClean: windowOnly('setup'),
  skillsImport: windowOnly('setup'),
  playbookSave: windowOnly('setup'),
  playbookDelete: windowOnly('setup'),
  playbookReorder: windowOnly('setup'),
  playbooksImport: windowOnly('setup'),
  decisionRemove: windowOnly('local'),
  captureDelete: windowOnly('local'),
  timerDiscard: windowOnly('local'),
  timerHide: windowOnly('local'),
  conversationUpdate: windowOnly('setup'),
  conversationDelete: windowOnly('setup'),
  messageDraftEdit: windowOnly('local'),
  messageDraftState: windowOnly('local'),
  messageRuleState: windowOnly('local'),
  messageDelete: windowOnly('setup'),
  errorDelete: windowOnly('local'),
  errorsClear: windowOnly('local'),
};

/** What a mutation does, whoever may run it. */
export const mutationEffect = (name: MutationName): Effect => {
  const access = MUTATION_ACCESS[name];
  return typeof access === 'string' ? access : access.effect;
};

/** Whether a mutation changes Jira: it applies locally and goes through the outbox. */
export const isJiraMutation = (name: MutationName) =>
  mutationEffect(name) === 'jira';

// ── Commands: what a plugin may run (`relay.run`) ─────────────────────────

/**
 * Main-host commands a caller outside Relay's windows may run by id (a
 * plugin's `relay.run`), by effect. A command not named is refused: window
 * commands (they move a window, not data), settings, access, approvals,
 * other plugins.
 */
export const COMMAND_ACCESS: Partial<Record<CommandId, Effect>> = {
  'people.search': 'read',
  'playbooks.plan': 'read',
  'rules.run': 'read',
  'sync.refreshAll': 'read',
  'activity.refresh': 'read',
  'timers.start': 'local',
  'timers.switch': 'local',
  'timers.stop': 'local',
  'timers.stopAll': 'local',
  'issues.move': 'jira',
  'inbox.done': 'local',
  'inbox.dismiss': 'local',
  'inbox.snooze': 'local',
  'inbox.wake': 'local',
};

/** Commands that also need "Allow Jira searches": they reach Jira itself. */
export const JIRA_SEARCH_COMMANDS: ReadonlySet<CommandId> = new Set([
  'issues.jqlSearch',
]);

// ── MCP tools: what each one does ──────────────────────────────────────────

/**
 * Every MCP tool's effect (docs/mcp-server.md › Tools): it decides which
 * clients see the tool (listing), who may call it, and whether a call waits
 * for the user's OK. A tool missing here can't be built (`tool()` throws).
 */
export const TOOL_EFFECTS: Record<string, Effect> = {
  // Issues
  list_issues: 'read',
  search_issues: 'read',
  search_all: 'read',
  list_epic_issues: 'read',
  get_release_readiness: 'read',
  search_jira: 'read',
  get_issue: 'read',
  get_mentions: 'read',
  find_people: 'read',
  get_triage_suggestions: 'read',
  // Issue changes. A draft issue's (D-1) changes stay in Relay until it is
  // published, so on a draft they run at once, never asking.
  transition_issue: 'jira',
  assign_issue: 'jira',
  set_field: 'jira',
  set_fields: 'jira',
  link_issues: 'jira',
  unlink_issues: 'jira',
  add_web_link: 'jira',
  remove_web_link: 'jira',
  remove_attachment: 'jira',
  propose_changes: 'draft',
  // Comments
  get_issue_comments: 'read',
  list_comments: 'read',
  add_comment: 'jira',
  edit_comment: 'jira',
  delete_comment: 'jira',
  // Inbox
  get_inbox: 'read',
  get_notifications: 'read',
  mark_read: 'local',
  mark_unread: 'local',
  mark_done: 'local',
  mark_not_mine: 'local',
  snooze: 'local',
  bring_back: 'local',
  // Worklogs
  get_worklogs: 'read',
  add_worklog: 'jira',
  edit_worklog: 'jira',
  delete_worklog: 'jira',
  // Timesheet
  get_activity: 'read',
  get_standup: 'read',
  get_timesheet_drafts: 'read',
  generate_timesheet_drafts: 'draft',
  add_timesheet_drafts: 'draft',
  accept_timesheet_drafts: 'jira',
  discard_timesheet_drafts: 'draft',
  get_handover: 'read',
  // Draft issues
  create_issue_draft: 'draft',
  list_issue_drafts: 'read',
  publish_issue_drafts: 'jira',
  discard_issue_drafts: 'draft',
  // Rules
  list_rules: 'read',
  get_rule: 'read',
  export_rules: 'read',
  get_rule_history: 'read',
  preview_rules: 'read',
  find_status: 'read',
  draft_rule: 'read',
  check_rule: 'read',
  save_rule: 'setup',
  delete_rules: 'setup',
  set_rules_enabled: 'setup',
  reorder_rules: 'setup',
  import_rules: 'setup',
  apply_rules: 'setup',
  // Tabs
  list_tabs: 'read',
  open_tabs: 'local',
  close_tabs: 'local',
  pin_tabs: 'local',
  // Assistant
  list_skills: 'read',
  save_skill: 'setup',
  delete_skills: 'setup',
  list_chats: 'read',
  get_chat: 'read',
  delete_chats: 'setup',
  // Decision record
  list_decisions: 'read',
  add_decision: 'local',
  // Timers
  list_timers: 'read',
  start_timer: 'local',
  stop_timer: 'local',
  // Playbooks
  list_playbooks: 'read',
  plan_playbook: 'read',
  // Plugins: needs the plugin's own level too (`pluginsRunLevel`).
  run_plugin: 'read',
  // Browser
  browser_tabs: 'read',
  browser_page_tools: 'read',
  browser_open: 'read',
  browser_back: 'read',
  browser_wait_for_user: 'read',
  browser_page_call: 'external',
  browser_wait_for_tools: 'read',
  browser_screenshot: 'read',
  browser_record_start: 'read',
  browser_record_stop: 'read',
  browser_video_start: 'read',
  browser_video_stop: 'read',
  // App
  get_sync_status: 'read',
  get_errors: 'read',
  refresh: 'read',
  get_settings: 'read',
  get_request: 'read',
};

/**
 * A tool's effect, an old name's by its new one (`MCP_TOOL_ALIASES`);
 * throws for a tool this table doesn't decide.
 */
export function toolEffect(name: string): Effect {
  const effect = TOOL_EFFECTS[currentToolName(name)];
  if (!effect) throw new Error(`No access decided for the MCP tool ${name}.`);
  return effect;
}

/** Tools that also need "Allow Jira searches" (`mcpAllowJql`). */
export const JIRA_SEARCH_TOOLS: ReadonlySet<string> = new Set(['search_jira']);

// ── Checks ─────────────────────────────────────────────────────────────────

export const mayQuery = (level: AccessLevel, name: QueryName) =>
  QUERY_ACCESS[name] !== null && allows(level, 'read');

export function mayMutate(level: AccessLevel, name: MutationName) {
  const access = MUTATION_ACCESS[name];
  return typeof access === 'string' && allows(level, access);
}

export function mayRunCommand(
  level: AccessLevel,
  id: CommandId,
  allowJiraSearch = false,
) {
  if (JIRA_SEARCH_COMMANDS.has(id))
    return allowJiraSearch && allows(level, 'read');
  const effect = COMMAND_ACCESS[id];
  return effect !== undefined && allows(level, effect);
}

export const mayCallTool = (level: AccessLevel, name: string) =>
  currentToolName(name) in TOOL_EFFECTS && allows(level, toolEffect(name));

/**
 * Whether a caller at `caller` may run a command of a plugin granted
 * `plugin` (MCP's `run_plugin`): never one that may do more than it.
 */
export const mayRunPlugin = (caller: AccessLevel, plugin: AccessLevel) =>
  plugin !== 'off' && caller !== 'off' && !widens(caller, plugin);
