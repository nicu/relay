// Settings › Access: the local MCP server, and who can act on the data.

import { settingRow } from '../../preferences';

export const ACCESS_ROWS = [
  // Settings › Plugins.
  settingRow({
    section: 'plugins',
    group: 'plugins.installed',
    order: 5,
    id: 'plugins.installed',
    label: 'Plugins',
    paletteLabel: 'Plugins: installed',
    description:
      'Off: it can’t use Relay. Read: it reads, and makes drafts that wait for you. Read & write: it may also change issues.',
    control: { type: 'plugin-list' },
  }),
  settingRow({
    section: 'plugins',
    group: 'plugins.installed',
    order: 10,
    id: 'plugins.folder',
    label: 'Plugins folder',
    paletteLabel: 'Plugins folder',
    description:
      'Copy a plugin’s folder (its plugin.json and index.js) into it to add it; delete it there to remove it.',
    control: {
      type: 'button',
      label: 'Open folder',
      command: 'plugins.openFolder',
    },
  }),
  settingRow({
    section: 'plugins',
    group: 'plugins.installed',
    order: 20,
    id: 'plugins.refresh',
    label: 'Refresh',
    paletteLabel: 'Refresh plugins',
    description:
      'After adding, changing or deleting a plugin in the folder: Relay reads it again, and changed plugins start again with their new code.',
    control: { type: 'button', label: 'Refresh', command: 'plugins.refresh' },
  }),
  settingRow({
    section: 'access',
    group: 'access.mcpServer',
    order: 10,
    id: 'access.mcpServer',
    label: 'Local MCP server',
    paletteLabel: 'MCP server',
    description:
      'Lets AI apps on this computer (Claude Code, Claude Desktop, Codex and ChatGPT, Cursor) use Relay, each as far as its row below allows.',
    control: { type: 'mcp-server' },
  }),
  settingRow({
    section: 'access',
    group: 'access.mcpServer',
    order: 20,
    id: 'access.mcpPort',
    label: 'Port',
    paletteLabel: 'MCP port',
    description: 'Local only (127.0.0.1).',
    control: { type: 'number', pref: 'mcpPort', min: 1024, max: 65535 },
  }),
  settingRow({
    section: 'access',
    group: 'access.who',
    order: 10,
    id: 'access.list',
    label: 'Access',
    paletteLabel: 'Access: AI assistants and MCP clients',
    description:
      'Off: it can’t use Relay. Read: it reads, and makes drafts and proposals that wait for you. Read & write: it may also change issues, Inbox, rules and pages. ChatGPT’s chats can’t reach a server on this computer; its desktop app uses Relay through Codex.',
    control: { type: 'access-list' },
  }),
  settingRow({
    section: 'access',
    group: 'access.who',
    order: 20,
    id: 'access.askBeforeChanges',
    label: 'Ask before changes',
    description:
      'Changes to Jira, rules and skills, and actions on web pages wait for your OK in the review dialog, from the Assistant and every app alike. Drafts never ask: they wait for you anyway.',
    control: { type: 'toggle', pref: 'askBeforeChanges' },
  }),
  settingRow({
    section: 'access',
    group: 'access.who',
    order: 30,
    id: 'access.allowJql',
    label: 'Allow Jira searches',
    paletteLabel: 'Access: allow Jira searches',
    description:
      'Lets them run JQL on Jira with your account, beyond the issues stored here.',
    control: { type: 'toggle', pref: 'allowJiraSearch' },
  }),
  settingRow({
    section: 'access',
    group: 'access.who',
    order: 40,
    id: 'access.tools',
    label: 'Tools',
    paletteLabel: 'MCP tools',
    description:
      'What they may call, the Assistant included. A tool ticked off is offered to none of them.',
    control: { type: 'mcp-tools' },
  }),
];
