// The MCP server's shared shapes (docs/mcp-server.md): clients, the status
// store, approval requests, and the config snippets Settings copies.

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
 * What one client may do in its account, within that account's MCP mode: a
 * read-write client is read-only while the mode is. New clients start
 * read-only.
 */
export type McpClientAccess = 'read' | 'read-write';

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
      'search',
      'list_epic_issues',
      'jql_search',
      'get_issue',
      'get_mentions',
      'find_people',
      'triage_suggestions',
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
      'add_link',
      'remove_link',
      'remove_attachment',
      'changes_propose',
    ],
  },
  {
    title: 'Comments',
    tools: [
      'get_comments',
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
      'inbox_mark_read',
      'inbox_mark_unread',
      'inbox_done',
      'inbox_dismiss',
      'inbox_snooze',
      'inbox_wake',
    ],
  },
  {
    title: 'Worklogs',
    tools: ['get_worklogs', 'log_work', 'edit_worklog', 'delete_worklog'],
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
      'handover',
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
      'rules_list',
      'rules_get',
      'rules_export',
      'rules_history',
      'rules_run',
      'rules_find_status',
      'rules_draft',
      'rules_check',
      'rules_save',
      'rules_delete',
      'rules_toggle',
      'rules_reorder',
      'rules_import',
      'rules_resort',
    ],
  },
  {
    title: 'Tabs',
    tools: ['tabs_list', 'tabs_open', 'tabs_close', 'tabs_pin'],
  },
  {
    title: 'Assistant',
    tools: [
      'skills_list',
      'skills_save',
      'skills_delete',
      'chats_list',
      'chats_get',
      'chats_delete',
    ],
  },
  {
    title: 'Product knowledge',
    tools: [
      'knowledge_issue_code',
      'knowledge_code_issues',
      'knowledge_search',
      'docs_for',
      'docs_search',
      'docs_read',
    ],
  },
  {
    title: 'Decision record',
    tools: ['decisions_list', 'decisions_add'],
  },
  {
    title: 'Timers',
    tools: ['timers_list', 'timer_start', 'timer_stop'],
  },
  {
    title: 'Playbooks',
    tools: ['playbooks_list', 'playbook_plan'],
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
      'settings_get',
      'get_request',
    ],
  },
];

export const MCP_OTHER_GROUP = 'Other';

/** The group a tool is listed under in Settings. */
export const mcpToolGroup = (name: string) =>
  MCP_TOOL_GROUPS.find((group) => group.tools.includes(name))?.title ??
  MCP_OTHER_GROUP;

/**
 * A tool the server can offer, for Settings to tick on or off: `read` ones
 * go to every client, `local` ones change only what stays in Relay, `write`
 * ones only to clients that may write.
 */
export interface McpToolInfo {
  name: string;
  mode: 'read' | 'local' | 'write';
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
 * title bar's `N to review`, beside the change sets), never Inbox.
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
  /** `rules_import` / `rules_save`: names of the rules it would replace ("Blocked (built-in)"). */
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
