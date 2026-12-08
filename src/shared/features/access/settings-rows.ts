// Settings › Access: who can act on the data, the local MCP server and its apps, the websites.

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
    group: 'access.who',
    order: 10,
    id: 'access.level',
    label: 'AI apps',
    paletteLabel: 'Access: AI apps',
    description:
      'Off: they can’t use Relay. Read: they read, and make drafts and proposals that wait for you. Read & write: they may also change issues, rules and pages. One level for every app below.',
    control: { type: 'access-level' },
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
    group: 'access.mcpServer',
    order: 10,
    id: 'access.mcpServer',
    label: 'Local MCP server',
    paletteLabel: 'MCP server',
    description:
      'Lets AI apps on this computer (Claude Code, Claude Desktop, Codex and ChatGPT, Cursor) use Relay, as far as the level above allows.',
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
    shownWhen: 'mcpServer',
  }),
  settingRow({
    section: 'access',
    group: 'access.mcpServer',
    order: 30,
    id: 'access.list',
    label: 'Apps',
    paletteLabel: 'Access: MCP apps',
    description:
      'Each app connects with its own key: Add client gives its setup. ChatGPT’s chats can’t reach a server on this computer; its desktop app uses Relay through Codex.',
    control: { type: 'access-list' },
  }),
  // Its own section, Trusted sites, under Automation (until 1.0.4 Access's
  // Websites).
  settingRow({
    section: 'sites',
    group: 'sites.list',
    order: 10,
    id: 'sites.list',
    label: 'Websites',
    paletteLabel: 'Trusted sites',
    description:
      'AI apps act in your browser on these sites without asking, as allowed once from the review.',
    control: { type: 'browser-sites' },
    shownWhen: 'browserSites',
  }),
];
