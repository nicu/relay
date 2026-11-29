// The sites the AI assistants may act on in the user's browser.

import { preference } from '../../preferences';

export const BROWSER_PREFERENCES = {
  /**
   * The sites (hosts) the AI assistants may act on in the user's browser
   * without asking again (the `browser` effect): each added when the user
   * approved a first act there, removed in Settings › Access.
   */
  browserSites: preference<string[]>({
    default: [],
    scope: 'account',
    read: (value, { fallback }) =>
      Array.isArray(value)
        ? [
            ...new Set(
              (value as unknown[]).filter(
                (host): host is string => typeof host === 'string' && !!host,
              ),
            ),
          ]
        : fallback,
  }),
};
