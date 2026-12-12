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
        'time-tracking/tutorial',
        'time-tracking/timers',
        'time-tracking/calendar',
        'time-tracking/signals',
        'time-tracking/drafts',
        'time-tracking/review',
        'time-tracking/setup',
        'time-tracking/timesheet',
      ],
    },
    {
      type: 'category',
      label: 'Inbox and rules',
      collapsed: false,
      items: ['inbox-and-rules', 'inbox-tutorial'],
    },
    {
      type: 'category',
      label: 'Your issues',
      collapsed: false,
      items: [
        'my-work-and-triage',
        'my-work-tutorial',
        'issue-tutorial',
        'testing-tutorial',
        'views-and-filters',
        'projects-epics-releases',
        'epics-tutorial',
        'releases',
        'releases-tutorial',
        'releases-dev-tutorial',
        'draft-issues',
      ],
    },
    {
      type: 'category',
      label: 'Finding your way',
      collapsed: false,
      items: [
        'finding-issues',
        'search-tutorial',
        'menus',
        'menus-tutorial',
        'tabs',
        'tabs-tutorial',
      ],
    },
    {
      type: 'category',
      label: 'Automation and AI',
      collapsed: false,
      items: [
        'playbooks',
        'automation-tutorial',
        'assistant',
        'assistant-tutorial',
        'skills',
        'mcp-and-access',
        'using-plugins',
      ],
    },
    {
      type: 'category',
      label: 'Offline',
      collapsed: false,
      items: ['offline-and-sync', 'working-offline', 'offline-tutorial'],
    },
    'settings',
    'settings-tutorial',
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
