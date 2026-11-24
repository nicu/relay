// The MCP server's shared shapes (docs/mcp-server.md): clients, the status
// store, approval requests, and the config snippets Settings copies.

import type { AccessLevel, Effect } from './access';

export type McpClientKind =
  | 'claude-code'
  | 'claude-desktop'
  /** Codex's CLI, IDE extension and the ChatGPT desktop app: one config file. */
  | 'codex'
  | 'cursor'
  | 'other';

export const MCP_CLIENT_KINDS: { kind: McpClientKind; label: string }[] = [
  { kind: 'claude-code', label: 'Claude Code' },
  { kind: 'claude-desktop', label: 'Claude Desktop' },
  { kind: 'codex', label: 'Codex / ChatGPT' },
  { kind: 'cursor', label: 'Cursor' },
  { kind: 'other', label: 'Other' },
];

/**
 * What one client may do in its account (Settings › Access, shared/
 * access.ts): off, read, or read and write. New clients start read-only.
 */
export type McpClientAccess = AccessLevel;

/** A client allowed to call the server; its token lives in the OS credential store. */
export interface McpClient {
  id: string;
  kind: McpClientKind;
  label: string;
  /**
   * The Jira account it belongs to (its key), the one shown when it was
   * added: it reaches that account only (docs/mcp-server.md › Accounts).
   */
  account: string;
  access: McpClientAccess;
  createdAt: number;
  lastUsedAt: number | null;
  /** What the client reported in `initialize` (`clientInfo`). */
  reportedName: string | null;
  reportedVersion: string | null;
}

/**
 * The tools by what they work on, in Settings' order: a group is switched on
 * or off at once there. A tool in none is in `MCP_OTHER_GROUP`.
 */
export const MCP_TOOL_GROUPS: { title: string; tools: string[] }[] = [
  {
    title: 'Issues',
    tools: [
      'list_issues',
      'search_issues',
      'search_all',
      'list_epic_issues',
      'get_release_readiness',
      'search_jira',
      'get_issue',
      'get_mentions',
      'find_people',
      'get_triage_suggestions',
    ],
  },
  {
    title: 'Issue changes',
    tools: [
      'transition_issue',
      'assign_issue',
      'set_field',
      'set_fields',
      'link_issues',
      'unlink_issues',
      'add_web_link',
      'remove_web_link',
      'remove_attachment',
      'propose_changes',
    ],
  },
  {
    title: 'Comments',
    tools: [
      'get_issue_comments',
      'list_comments',
      'add_comment',
      'edit_comment',
      'delete_comment',
    ],
  },
  {
    title: 'Inbox',
    tools: [
      'get_inbox',
      'get_notifications',
      'mark_read',
      'mark_unread',
      'mark_done',
      'mark_not_mine',
      'snooze',
      'bring_back',
    ],
  },
  {
    title: 'Worklogs',
    tools: ['get_worklogs', 'add_worklog', 'edit_worklog', 'delete_worklog'],
  },
  {
    title: 'Timesheet',
    tools: [
      'get_activity',
      'get_standup',
      'get_timesheet_drafts',
      'generate_timesheet_drafts',
      'add_timesheet_drafts',
      'accept_timesheet_drafts',
      'discard_timesheet_drafts',
      'get_handover',
    ],
  },
  {
    title: 'Draft issues',
    tools: [
      'create_issue_draft',
      'list_issue_drafts',
      'publish_issue_drafts',
      'discard_issue_drafts',
    ],
  },
  {
    title: 'Rules',
    tools: [
      'list_rules',
      'get_rule',
      'export_rules',
      'get_rule_history',
      'preview_rules',
      'find_status',
      'draft_rule',
      'check_rule',
      'save_rule',
      'delete_rules',
      'set_rules_enabled',
      'reorder_rules',
      'import_rules',
      'apply_rules',
    ],
  },
  {
    title: 'Tabs',
    tools: ['list_tabs', 'open_tabs', 'close_tabs', 'pin_tabs'],
  },
  {
    title: 'Assistant',
    tools: [
      'list_skills',
      'save_skill',
      'delete_skills',
      'list_chats',
      'get_chat',
      'delete_chats',
    ],
  },
  {
    title: 'Decision record',
    tools: ['list_decisions', 'add_decision'],
  },
  {
    title: 'Timers',
    tools: ['list_timers', 'start_timer', 'stop_timer'],
  },
  {
    title: 'Playbooks',
    tools: ['list_playbooks', 'plan_playbook'],
  },
  {
    title: 'Plugins',
    tools: ['run_plugin'],
  },
  {
    title: 'Browser',
    tools: [
      'browser_tabs',
      'browser_page_tools',
      'browser_open',
      'browser_back',
      'browser_wait_for_user',
      'browser_page_call',
      'browser_wait_for_tools',
      'browser_screenshot',
      'browser_record_start',
      'browser_record_stop',
      'browser_video_start',
      'browser_video_stop',
    ],
  },
  {
    title: 'App',
    tools: [
      'get_sync_status',
      'get_errors',
      'refresh',
      'get_settings',
      'get_request',
    ],
  },
];

/**
 * Tools' old names, kept for one release as deprecated aliases
 * (docs/mcp-server.md › Tool names): an MCP client still lists and calls
 * them, described as the old name of the new one, and a saved
 * `mcpDisabledTools` moves to the new names. The Assistant and Settings
 * see only the new names. Old name → new name.
 */
export const MCP_TOOL_ALIASES: Readonly<Record<string, string>> = {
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
  plugins_run: 'run_plugin',
  settings_get: 'get_settings',
};

/** A tool's current name: an old one's new name, else itself. */
export const currentToolName = (name: string) =>
  Object.hasOwn(MCP_TOOL_ALIASES, name) ? MCP_TOOL_ALIASES[name] : name;

/** How an old name describes itself in a client's list. */
export const aliasDescription = (name: string) =>
  `Old name of ${name}, kept for one release: call ${name} instead. It works the same.`;

export const MCP_OTHER_GROUP = 'Other';

/** The group a tool is listed under in Settings. */
export const mcpToolGroup = (name: string) =>
  MCP_TOOL_GROUPS.find((group) => group.tools.includes(name))?.title ??
  MCP_OTHER_GROUP;

/**
 * A tool the server can offer, for Settings to tick on or off, with its
 * effect (`TOOL_EFFECTS`): who gets it and whether it asks first.
 */
export interface McpToolInfo {
  name: string;
  mode: Effect;
  /** The first sentence of its description. */
  summary: string;
}

/** Store `mcp.status`. */
export interface McpStatus {
  listening: boolean;
  port: number;
  error?: string;
  clients: McpClient[];
  /** Every tool, whether or not it is switched off (`mcpDisabledTools`). */
  tools: McpToolInfo[];
}

export type McpRequestStatus = 'pending' | 'approved' | 'denied' | 'expired';

/**
 * A write a client asked for, waiting for the user in Relay's review (the
 * sidebar's `N to review`, beside the change sets), never Inbox.
 */
export interface McpRequest {
  id: string;
  clientId: string;
  /** The client's label at the time ("Claude Code"). */
  clientLabel: string;
  tool: string;
  /** "Turn off rule “Blocked”". */
  summary: string;
  status: McpRequestStatus;
  createdAt: number;
  decidedAt: number | null;
  /** The tool's result once approved, as JSON. */
  result?: unknown;
  error?: string;
}

/** Requests expire after this long. */
export const MCP_REQUEST_TTL = 24 * 60 * 60 * 1000;

/** A request waiting for review, as its dialog shows it (query `mcpRequests`). */
export interface PendingMcpRequest {
  id: string;
  clientLabel: string;
  tool: string;
  summary: string;
  createdAt: number;
  /** The tool's input as the client sent it, as JSON. */
  args?: unknown;
  /** `import_rules` / `save_rule`: names of the rules it would replace ("Blocked (built-in)"). */
  replaces?: string[];
}

/** A request's sentence: "Claude Code wants to turn off rule “Blocked”". */
export function mcpRequestText(
  request: Pick<PendingMcpRequest, 'clientLabel' | 'summary'>,
) {
  const { clientLabel, summary } = request;
  return `${clientLabel} wants to ${summary.charAt(0).toLowerCase()}${summary.slice(1)}`;
}

/** Who asks, and that nothing changes before the user approves. */
export function mcpRequestNote(clientLabel: string) {
  return `An MCP request from ${clientLabel}: nothing changes until you approve it, and you can undo an approval.`;
}

/** A request's arguments, pretty-printed; none without them. */
export const mcpRequestArgsJson = (args: unknown) =>
  args === undefined
    ? undefined
    : (JSON.stringify(args, null, 2) ?? String(args));

/** A replaced rule as written in the warning: “Blocked” (built-in). */
export function replacedLabel(label: string) {
  if (label.startsWith('“')) return label;
  const builtIn = /^(.*) \(built-in\)$/.exec(label);
  return builtIn ? `“${builtIn[1]}” (built-in)` : `“${label}”`;
}

/**
 * The name a client's config gives Relay's server: `relay-work` for
 * work.atlassian.net, so the AI app shows which account it reaches; `relay`
 * for a site without one.
 */
export function mcpServerName(host: string | undefined) {
  const first = (host ?? '')
    .replace(/^https?:\/\//, '')
    .split(/[.:/]/)[0]
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return first ? `relay-${first}` : 'relay';
}

/** The text Settings copies for a client: a command or a JSON entry. */
export function mcpConfigSnippet(input: {
  kind: McpClientKind;
  port: number;
  token: string;
  /** The server entry's name (`mcpServerName`); `relay` when absent. */
  name?: string;
  /**
   * Claude Desktop: how to run the bridge (the app binary and script path),
   * and any env it needs besides the token (dev: ELECTRON_RUN_AS_NODE).
   */
  bridge?: { command: string; args: string[]; env?: Record<string, string> };
}): string {
  const url = `http://127.0.0.1:${input.port}/mcp`;
  const name = input.name ?? 'relay';
  switch (input.kind) {
    case 'claude-code':
      return `claude mcp add --transport http ${name} ${url} --header "Authorization: Bearer ${input.token}"`;
    case 'claude-desktop':
      return JSON.stringify(
        {
          mcpServers: {
            [name]: {
              command: input.bridge?.command ?? 'Relay',
              args: input.bridge?.args ?? [],
              env: {
                ...input.bridge?.env,
                RELAY_MCP_TOKEN: input.token,
              },
            },
          },
        },
        null,
        2,
      );
    case 'codex':
      // ~/.codex/config.toml, shared by the Codex CLI, its IDE extension and
      // the ChatGPT desktop app. A static header: an app started from the
      // desktop may not see the shell's environment variables.
      return [
        `[mcp_servers.${name}]`,
        `url = "${url}"`,
        `http_headers = { Authorization = "Bearer ${input.token}" }`,
      ].join('\n');
    default:
      // Cursor's ~/.cursor/mcp.json shape, which most HTTP clients share.
      return JSON.stringify(
        {
          mcpServers: {
            [name]: {
              url,
              headers: { Authorization: `Bearer ${input.token}` },
            },
          },
        },
        null,
        2,
      );
  }
}
