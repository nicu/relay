import type { SidebarsConfig } from '@docusaurus/plugin-content-docs';

// The Guide: Relay's two reasons to exist first (time tracking without
// timers, and the Inbox), then getting started, then what a user does by
// theme, then the reference pages made from the app (scripts/reference.ts).
// Every page is an entry, so the one shown is always marked.
const sidebars: SidebarsConfig = {
  guide: [
    'index',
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
    'getting-started',
    {
      type: 'category',
      label: 'Finding your way',
      collapsed: false,
      items: ['go-to-issue', 'menus', 'tabs'],
    },
    {
      type: 'category',
      label: 'Your issues',
      collapsed: false,
      items: ['views-and-filters', 'epics', 'draft-issues'],
    },
    {
      type: 'category',
      label: 'The Assistant',
      collapsed: false,
      items: ['assistant', 'recipes'],
    },
    {
      type: 'category',
      label: 'Offline',
      collapsed: false,
      items: ['offline-and-sync', 'working-offline'],
    },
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
