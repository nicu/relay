// Rules' preferences: running after sync, and the testing instructions'
// field and template (Rules page, Testing instructions).

import { bool, preference } from '../../preferences';

export const RULES_PREFERENCES = {
  rulesRunAfterSync: preference<boolean>({
    default: true,
    scope: 'account',
    read: (value, { fallback }) => bool(value, fallback),
  }),
  /** Custom field id; null = found by name. */
  testField: preference<string | null>({
    default: null,
    scope: 'account',
    read: (value) => (typeof value === 'string' && value ? value : null),
  }),
  /** Template text; null = learned from issues. */
  testTemplate: preference<string | null>({
    default: null,
    scope: 'account',
    read: (value) => (typeof value === 'string' && value.trim() ? value : null),
  }),
};
