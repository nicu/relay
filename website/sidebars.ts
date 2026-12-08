import type { SidebarsConfig } from '@docusaurus/plugin-content-docs';

// The Guide: what Relay does that Jira can't first (bulk updates,
// timesheets that fill themselves, local search, an Inbox of rules), then
// getting started, then what a user does by page and theme, then the
// reference pages made from the app (scripts/reference.ts). Every page is
// an entry, so the one shown is always marked.
const sidebars: SidebarsConfig = {
  guide: [
    'index',
    {
      type: 'category',
      label: 'Highlights',
      collapsed: false,
      items: ['relay-vs-jira', 'timesheets-and-inbox', 'bulk-updates'],
    },
    'getting-started',
    {
      type: 'category',
      label: 'Time tracking without timers',
      collapsed: false,
      items: [
        'time-tracking/index',
        'time-tracking/signals',
        'time-tracking/drafts',
        'time-tracking/review',
        'time-tracking/setup',
        'time-tracking/timesheet',
      ],
    },
    'inbox-and-rules',
    {
      type: 'category',
      label: 'Your issues',
      collapsed: false,
      items: [
        'my-work-and-triage',
        'views-and-filters',
        'projects-epics-releases',
        'releases',
        'draft-issues',
      ],
    },
    {
      type: 'category',
      label: 'Finding your way',
      collapsed: false,
      items: ['finding-issues', 'menus', 'tabs'],
    },
    {
      type: 'category',
      label: 'Automation and AI',
      collapsed: false,
      items: [
        'playbooks',
        'assistant',
        'skills',
        'mcp-and-access',
        'using-plugins',
      ],
    },
    {
      type: 'category',
      label: 'Offline',
      collapsed: false,
      items: ['offline-and-sync', 'working-offline'],
    },
    'settings',
    'diagnostics',
    'privacy-and-security',
    {
      type: 'category',
      label: 'Reference',
      collapsed: false,
      items: [
        'reference/keyboard-shortcuts',
        'reference/search-operators',
        'reference/settings',
      ],
    },
  ],
};

export default sidebars;
