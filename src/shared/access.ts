// What may touch the user's data (docs/security.md › Access): one table for
// everything outside Relay's own windows that acts on it — Relay's
// Assistant, each MCP client and each plugin. Each has one level, Off /
// Read / Read & write (Settings › Access); what a level allows is decided
// here, by the effect of each query, mutation, command and MCP tool, and
// MCP, the Assistant and plugins all check against it.

import type { CommandId } from './commands';
import type { MutationName } from './data/mutations';
import type { QueryName } from './data/queries';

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
 * - `browser`: acts in a tab of the user's browser (opens a page, clicks,
 *   types, records): asks once per site (`browserSites`), then a site the
 *   user let it act on runs at once.
 */
export type Effect =
  | 'read'
  | 'draft'
  | 'local'
  | 'setup'
  | 'jira'
  | 'external'
  | 'browser';

/** The level each effect needs. */
export const EFFECT_LEVEL: Record<Effect, Exclude<AccessLevel, 'off'>> = {
  read: 'read',
  draft: 'read',
  local: 'read-write',
  setup: 'read-write',
  jira: 'read-write',
  external: 'read-write',
  browser: 'read-write',
};

/** Whether an effect waits for the user's OK while "Ask before changes" is on. */
export const EFFECT_ASKS: Record<Effect, boolean> = {
  read: false,
  draft: false,
  local: false,
  setup: true,
  jira: true,
  external: true,
  // Once per site: `writeOrAsk` lets a site the user allowed through.
  browser: true,
};

const rank = (level: AccessLevel) => ACCESS_LEVELS.indexOf(level);

/** Whether `level` allows a call with this effect. */
export const allows = (level: AccessLevel, effect: Effect) =>
  level !== 'off' && rank(level) >= rank(EFFECT_LEVEL[effect]);

/** The lower of two levels: a client never gets more than either allows. */
export const lowerLevel = (a: AccessLevel, b: AccessLevel): AccessLevel =>
  rank(a) <= rank(b) ? a : b;

/**
 * Every AI assistant's one level, from the levels each had before they
 * shared one: the lowest, so none gets more. A client turned off stays off
 * on its own and doesn't lower the rest.
 */
export const sharedAssistantLevel = (
  assistant: AccessLevel,
  clients: readonly AccessLevel[],
): AccessLevel =>
  clients
    .filter((level) => level !== 'off')
    .reduce((lowest, level) => lowerLevel(lowest, level), assistant);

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

// ── Left out: why one caller doesn't reach what another does ──────────────

/**
 * Read & write reaches the same set for every caller outside Relay's
 * windows: an MCP client, the Assistant, a plugin. What one of them is
 * left out of says why, here, in the table, never in a list beside it.
 */
export const LEFT_OUT_REASONS = {
  window:
    'Only means something in a window: what the user sees, drags or picks there.',
  review:
    'The user’s own decision in the review: approving, applying or dismissing what was asked.',
  files: 'Moves a file’s bytes, which don’t cross the bridge.',
  command:
    'Reached through its command (`inbox.done`, `inbox.snooze`, `inbox.wake`), which decides what the write alone doesn’t.',
  library:
    'Arranging the user’s rules, skills or playbooks on their page beyond what MCP’s tools do to them (saving and deleting; for rules also reordering, importing and turning on or off).',
  records:
    'The app’s own records of its windows: a chat’s messages, captures, errors.',
  proposes:
    'The Assistant proposes rules as a card the user saves (`propose_rule`).',
  browser:
    'Acts in the user’s signed-in browser: only for an AI assistant the user watches, never a plugin’s code.',
} as const;

export type LeftOut = keyof typeof LEFT_OUT_REASONS;

// ── Queries and mutations: what a plugin may call directly ────────────────

/**
 * Queries a caller outside Relay's windows may run directly (a plugin's
 * `relay.query`), with `read` or more: whatever an MCP tool reads, the
 * same. One left out says why (`LEFT_OUT_REASONS`). Every name is decided
 * here before it type-checks.
 */
export const QUERY_ACCESS: { [Q in QueryName]: 'read' | LeftOut } = {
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
  // What MCP's tools read too: drafts, suggestions, the user's setup.
  worklogDrafts: 'read',
  worklogDraft: 'read',
  worklogDraftsStatus: 'read',
  triageSuggestions: 'read',
  handover: 'read',
  rules: 'read',
  ruleRuns: 'read',
  skills: 'read',
  conversations: 'read',
  conversation: 'read',
  errors: 'read',
  issueFieldAssistant: 'window',
  settingsInfo: 'window',
  captures: 'records',
  changeSets: 'review',
  mcpRequests: 'review',
  ruleAsks: 'review',
};

/** A mutation no caller outside Relay's windows runs directly: what it does, and why. */
export interface WindowOnly {
  effect: Effect;
  leftOut: LeftOut;
}

const windowOnly = (effect: Effect, leftOut: LeftOut): WindowOnly => ({
  effect,
  leftOut,
});

/**
 * Every mutation's effect. A caller outside Relay's windows (a plugin's
 * `relay.mutate`) may run one directly by that effect, as an MCP tool that
 * calls it does (`TOOL_CALLS`); one left out says why. Every name is
 * decided here before it type-checks.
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
  // Deletes and drafts, as MCP's tools make them.
  issueCommentDelete: 'jira',
  worklogDelete: 'jira',
  issueAttachmentRemove: 'jira',
  issueDraftPublish: 'jira',
  issueDraftDiscard: 'draft',
  worklogDraftsGenerate: 'draft',
  worklogDraftsAccept: 'jira',
  worklogDraftsDiscard: 'draft',
  worklogDraftsAdd: 'draft',
  inboxMarkRead: 'local',
  inboxMarkUnread: 'local',
  ruleCreate: 'setup',
  ruleSave: 'setup',
  ruleDelete: 'setup',
  ruleToggle: 'setup',
  ruleReorder: 'setup',
  rulesImport: 'setup',
  rulesResort: 'setup',
  ruleDuplicate: windowOnly('setup', 'library'),
  ruleReset: windowOnly('setup', 'library'),
  ruleReplaceStatus: windowOnly('setup', 'library'),
  skillCreate: 'setup',
  skillSave: 'setup',
  skillDelete: 'setup',
  conversationDelete: 'setup',
  issueAttachmentAdd: windowOnly('jira', 'files'),
  issueAttachmentHold: windowOnly('jira', 'files'),
  worklogDraftsMove: windowOnly('draft', 'window'),
  worklogDraftsPin: windowOnly('draft', 'window'),
  mcpRequestApprove: windowOnly('jira', 'review'),
  mcpRequestDeny: windowOnly('local', 'review'),
  changeSetApply: windowOnly('jira', 'review'),
  changeSetDismiss: windowOnly('local', 'review'),
  ruleAskDismiss: windowOnly('local', 'review'),
  inboxMarkAll: windowOnly('local', 'window'),
  inboxClearAll: windowOnly('local', 'window'),
  issueMarkSeen: windowOnly('local', 'window'),
  triageDismiss: windowOnly('local', 'window'),
  inboxClear: windowOnly('local', 'command'),
  inboxSnooze: windowOnly('local', 'command'),
  inboxWake: windowOnly('local', 'command'),
  skillDuplicate: windowOnly('setup', 'library'),
  skillReorder: windowOnly('setup', 'library'),
  skillRestoreDefaults: windowOnly('setup', 'library'),
  skillStartClean: windowOnly('setup', 'library'),
  skillsImport: windowOnly('setup', 'library'),
  playbookSave: windowOnly('setup', 'library'),
  playbookDelete: windowOnly('setup', 'library'),
  playbookReorder: windowOnly('setup', 'library'),
  playbooksImport: windowOnly('setup', 'library'),
  decisionRemove: windowOnly('local', 'records'),
  captureDelete: windowOnly('local', 'records'),
  timerDiscard: windowOnly('local', 'window'),
  timerHide: windowOnly('local', 'window'),
  conversationUpdate: windowOnly('setup', 'records'),
  messageDraftEdit: windowOnly('local', 'records'),
  messageDraftState: windowOnly('local', 'records'),
  messageRuleState: windowOnly('local', 'records'),
  messageDelete: windowOnly('setup', 'records'),
  errorDelete: windowOnly('local', 'records'),
  errorsClear: windowOnly('local', 'records'),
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
 * Main-host commands with an effect: those a caller outside Relay's windows
 * may run by id (a plugin's `relay.run`), and those MCP's tools run
 * (`TOOL_CALLS`). A command not named is refused: window commands (they
 * move a window, not data), settings, access, approvals, other plugins.
 */
export const COMMAND_EFFECTS: Partial<Record<CommandId, Effect>> = {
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
  // A playbook's steps change Jira.
  'playbooks.run': 'jira',
  // What MCP's tools run.
  'issues.sprintChoices': 'read',
  'rules.draft': 'read',
  'rules.check': 'read',
  'tabs.open': 'local',
  'tabs.close': 'local',
  'tabs.setPinned': 'local',
  'browser.tabs': 'read',
  'browser.pageTools': 'read',
  'browser.back': 'browser',
  'browser.pageCall': 'external',
  'browser.snapshot': 'read',
  'browser.act': 'browser',
  'browser.open': 'browser',
  'browser.recordStart': 'browser',
  'browser.videoStart': 'browser',
  'browser.allowSite': 'setup',
  'browser.forgetSite': 'setup',
  'captures.attach': 'jira',
};

/** Commands with an effect that a plugin still doesn't run, and why. */
export const COMMAND_LEFT_OUT: Partial<Record<CommandId, LeftOut>> = {
  'browser.tabs': 'browser',
  'browser.pageTools': 'browser',
  'browser.back': 'browser',
  'browser.pageCall': 'browser',
  'browser.snapshot': 'browser',
  'browser.act': 'browser',
  'browser.open': 'browser',
  'browser.recordStart': 'browser',
  'browser.videoStart': 'browser',
  'browser.allowSite': 'browser',
  'browser.forgetSite': 'browser',
  'captures.attach': 'files',
};

/** Commands that also need "Allow Jira searches": they reach Jira itself. */
export const JIRA_SEARCH_COMMANDS: ReadonlySet<CommandId> = new Set([
  'issues.jqlSearch',
]);

// ── MCP tools: what each one does ──────────────────────────────────────────

/**
 * What each MCP tool calls that has an effect (a mutation, a main command):
 * its effect is derived from these, the strongest of them, so it can't say
 * less than it does. `writeOrAsk` refuses a write its tool doesn't name.
 */
export const TOOL_CALLS: Readonly<
  Record<string, readonly (MutationName | CommandId)[]>
> = {
  find_people: ['people.search'],
  transition_issue: ['issues.move'],
  assign_issue: ['issueAssign'],
  set_field: ['issueSetField', 'issues.sprintChoices'],
  set_fields: ['issueSetField', 'issues.sprintChoices'],
  link_issues: ['issueRelationAdd'],
  unlink_issues: ['issueRelationRemove'],
  add_web_link: ['issueLinkAdd'],
  remove_web_link: ['issueLinkRemove'],
  remove_attachment: ['issueAttachmentRemove'],
  add_comment: ['issueCommentAdd'],
  edit_comment: ['issueCommentEdit'],
  delete_comment: ['issueCommentDelete'],
  mark_read: ['inboxMarkRead'],
  mark_unread: ['inboxMarkUnread'],
  mark_done: ['inbox.done'],
  mark_not_mine: ['inbox.dismiss'],
  snooze: ['inbox.snooze'],
  bring_back: ['inbox.wake'],
  add_worklog: ['worklogAdd'],
  edit_worklog: ['worklogEdit'],
  delete_worklog: ['worklogDelete'],
  get_activity: ['activity.refresh'],
  generate_timesheet_drafts: ['worklogDraftsGenerate'],
  add_timesheet_drafts: ['worklogDraftsAdd'],
  accept_timesheet_drafts: ['worklogDraftsAccept'],
  discard_timesheet_drafts: ['worklogDraftsDiscard'],
  create_issue_draft: ['issueCreate', 'issueAssign'],
  publish_issue_drafts: ['issueDraftPublish'],
  discard_issue_drafts: ['issueDraftDiscard'],
  preview_rules: ['rules.run'],
  draft_rule: ['rules.draft'],
  check_rule: ['rules.check'],
  save_rule: ['ruleCreate', 'ruleSave', 'rulesImport'],
  delete_rules: ['ruleDelete'],
  set_rules_enabled: ['ruleToggle'],
  reorder_rules: ['ruleReorder'],
  import_rules: ['rulesImport'],
  apply_rules: ['rulesResort'],
  open_tabs: ['tabs.open'],
  close_tabs: ['tabs.close'],
  pin_tabs: ['tabs.setPinned'],
  save_skill: ['skillCreate', 'skillSave'],
  delete_skills: ['skillDelete'],
  delete_chats: ['conversationDelete'],
  add_decision: ['decisionAdd'],
  start_timer: ['timers.switch', 'timers.start'],
  stop_timer: ['timers.stopAll', 'timers.stop'],
  browser_tabs: ['browser.tabs'],
  browser_page_tools: ['browser.pageTools'],
  browser_back: ['browser.back'],
  browser_page_call: ['browser.pageCall'],
  run_playbook: ['playbooks.run'],
  browser_snapshot: ['browser.snapshot'],
  browser_click: ['browser.act'],
  browser_type: ['browser.act'],
  browser_press_key: ['browser.act'],
  browser_scroll: ['browser.act'],
  browser_hover: ['browser.act'],
  browser_open: ['browser.open'],
  browser_record_start: ['browser.recordStart'],
  browser_video_start: ['browser.videoStart'],
  attach_capture: ['captures.attach'],
};

/**
 * The effect of a tool that calls nothing with one (it reads, or acts on
 * the browser or a plugin through its own checks), and of one that does
 * less than what it calls (a new draft issue stays in Relay).
 */
const TOOL_OWN_EFFECTS: Readonly<Record<string, Effect>> = {
  list_issues: 'read',
  search_issues: 'read',
  search_all: 'read',
  list_epic_issues: 'read',
  get_release_readiness: 'read',
  search_jira: 'read',
  get_issue: 'read',
  get_mentions: 'read',
  get_triage_suggestions: 'read',
  propose_changes: 'draft',
  get_issue_comments: 'read',
  list_comments: 'read',
  get_inbox: 'read',
  get_notifications: 'read',
  get_worklogs: 'read',
  get_standup: 'read',
  get_timesheet_drafts: 'read',
  get_handover: 'read',
  create_issue_draft: 'draft',
  list_issue_drafts: 'read',
  list_rules: 'read',
  get_rule: 'read',
  export_rules: 'read',
  get_rule_history: 'read',
  find_status: 'read',
  list_tabs: 'read',
  list_skills: 'read',
  list_chats: 'read',
  get_chat: 'read',
  list_decisions: 'read',
  list_timers: 'read',
  list_playbooks: 'read',
  plan_playbook: 'read',
  browser_wait_for_user: 'read',
  browser_wait_for_tools: 'read',
  browser_screenshot: 'read',
  browser_record_stop: 'read',
  browser_video_stop: 'read',
  get_sync_status: 'read',
  get_errors: 'read',
  refresh: 'read',
  get_settings: 'read',
  get_request: 'read',
};

const EFFECT_ORDER: readonly Effect[] = [
  'read',
  'draft',
  'local',
  'setup',
  'jira',
  'browser',
  'external',
];

/** What a main command does; throws for one without an effect. */
export function commandEffect(id: CommandId): Effect {
  const effect = COMMAND_EFFECTS[id];
  if (!effect) throw new Error(`No effect decided for the command ${id}.`);
  return effect;
}

/** What a call does: its mutation's effect, else its command's. */
export const callEffect = (name: MutationName | CommandId): Effect =>
  name.includes('.')
    ? commandEffect(name as CommandId)
    : mutationEffect(name as MutationName);

/** The strongest of several effects (none: a read). */
const strongest = (effects: readonly Effect[]): Effect =>
  effects.reduce<Effect>(
    (top, one) =>
      EFFECT_ORDER.indexOf(one) > EFFECT_ORDER.indexOf(top) ? one : top,
    'read',
  );

/**
 * Every MCP tool's effect (docs/mcp-server.md › Tools), from what it calls
 * or its own: it decides which clients see the tool (listing), who may
 * call it, and whether a call waits for the user's OK. A tool missing here
 * can't be built (`tool()` throws).
 */
export const TOOL_EFFECTS: Readonly<Record<string, Effect>> = {
  ...Object.fromEntries(
    Object.entries(TOOL_CALLS).map(([name, calls]) => [
      name,
      strongest(calls.map(callEffect)),
    ]),
  ),
  ...TOOL_OWN_EFFECTS,
};

/**
 * MCP tools the Assistant doesn't get, though its level would allow them,
 * and why: it changes rules by proposing one as a card (`propose_rule`).
 * Everything else an MCP client at the same level gets, it gets.
 */
export const ASSISTANT_LEFT_OUT: Readonly<Record<string, LeftOut>> = {
  save_rule: 'proposes',
  import_rules: 'proposes',
  delete_rules: 'proposes',
  set_rules_enabled: 'proposes',
  reorder_rules: 'proposes',
  apply_rules: 'proposes',
};

/**
 * A tool's effect; throws for a tool this table doesn't decide.
 */
export function toolEffect(name: string): Effect {
  const effect = TOOL_EFFECTS[name];
  if (!effect) throw new Error(`No access decided for the MCP tool ${name}.`);
  return effect;
}

/** Tools that also need "Allow Jira searches" (`allowJiraSearch`). */
export const JIRA_SEARCH_TOOLS: ReadonlySet<string> = new Set(['search_jira']);

// ── Checks ─────────────────────────────────────────────────────────────────

export const mayQuery = (level: AccessLevel, name: QueryName) =>
  QUERY_ACCESS[name] === 'read' && allows(level, 'read');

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
  const effect = COMMAND_EFFECTS[id];
  return effect !== undefined && !COMMAND_LEFT_OUT[id] && allows(level, effect);
}

export const mayCallTool = (level: AccessLevel, name: string) =>
  name in TOOL_EFFECTS && allows(level, toolEffect(name));

/**
 * Whether a caller at `caller` may run a command of a plugin granted
 * `plugin` (its commands, each a tool): never one that may do more than it.
 */
export const mayRunPlugin = (caller: AccessLevel, plugin: AccessLevel) =>
  plugin !== 'off' && caller !== 'off' && !widens(caller, plugin);
