import type { SidebarsConfig } from '@docusaurus/plugin-content-docs';

// The Guide: what a user does, in the order they meet it, then the
// reference pages made from the app (scripts/reference.ts).
const sidebars: SidebarsConfig = {
  guide: [
    'index',
    'getting-started',
    'inbox-and-rules',
    'offline-and-sync',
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
