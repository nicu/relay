// Customize toolbar (docs/toolbars.md): each kind of header's hidden
// controls. App-wide, as it's about how the user likes Relay, whichever
// Jira account is open.

import { preference } from '../../preferences';
import {
  readToolbars,
  TOOLBARS_DEFAULT,
  type ToolbarsHidden,
} from '../../toolbars';

export const TOOLBARS_PREFERENCES = {
  /** Each toolbar's controls kept in its ⋯ (`TOOLBARS`' `hidden` at first). */
  toolbars: preference<ToolbarsHidden>({
    default: TOOLBARS_DEFAULT,
    scope: 'app',
    read: (value, { fallback }) => readToolbars(value, fallback),
  }),
};
