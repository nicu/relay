// The app's own preferences: how it starts, its dock badge and updates
// (Settings › General).

import { bool, oneOf, preference } from '../../preferences';
import { renamedId } from '../../renamed';

/** What Open to offers: where you left off, or any sidebar page. */
export type OpenTo =
  | 'last'
  | 'inbox'
  | 'my-work'
  | 'timesheet'
  | 'activity'
  | 'releases'
  | 'rules'
  | 'skills'
  | 'playbooks';

/** Where Open to may open (Settings › General): any sidebar page. */
const OPEN_TO: readonly OpenTo[] = [
  'last',
  'inbox',
  'my-work',
  'timesheet',
  'activity',
  'releases',
  'rules',
  'skills',
  'playbooks',
];

export const APP_PREFERENCES = {
  openAtLogin: preference<boolean>({
    default: false,
    scope: 'app',
    read: (value, { fallback }) => bool(value, fallback),
  }),
  /** `last`: where the window was when the app last closed; else a sidebar page. */
  openTo: preference<OpenTo>({
    default: 'last',
    scope: 'account',
    read: (value, { fallback }) =>
      oneOf(renamedId('page', String(value)), OPEN_TO, fallback),
  }),
  dockBadge: preference<'needs_me' | 'unread' | 'off'>({
    default: 'unread',
    scope: 'account',
    read: (value, { fallback }) =>
      oneOf(value, ['needs_me', 'unread', 'off'], fallback),
  }),
  autoUpdate: preference<boolean>({
    default: true,
    scope: 'app',
    read: (value, { fallback }) => bool(value, fallback),
  }),
};
