// The tab strip (View › Always Show Tabs).

import { bool, preference } from '../../preferences';

export const TABS_PREFERENCES = {
  /** The tab strip shows with one tab too (View › Always Show Tabs); off, it hides then. */
  alwaysShowTabs: preference<boolean>({
    default: false,
    scope: 'account',
    read: (value, { fallback }) => bool(value, fallback),
  }),
};
