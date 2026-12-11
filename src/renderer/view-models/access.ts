// What Settings › Access's list says: one level for every AI assistant
// (Relay's and each MCP client), and one for each plugin Relay doesn't ship,
// with the same Off / Read / Read & write.

import { ACCESS_LEVELS, type AccessLevel } from '../../shared/access';

export const ACCESS_LABELS: Record<AccessLevel, string> = {
  off: 'Off',
  read: 'Read',
  'read-write': 'Read & write',
};

/** The levels a row offers, as the control's options. */
export const accessOptions = (levels: readonly AccessLevel[] = ACCESS_LEVELS) =>
  levels.map((value) => ({ value, label: ACCESS_LABELS[value] }));
